/**
 * Single source of truth for the DevGuard Helm chart configuration.
 *
 * Plain values render straight into values.yaml. Wrap a value in `f(value, opts)`
 * to attach a comment, an inline comment, a blank line, or Rancher `question`
 * metadata. Run `bun run generate` (see generate.ts) to emit:
 *   - values.yaml     the full chart defaults, with comments
 *   - questions.yaml  the Rancher install form (subset of fields with `question`)
 */
import { f, banner, type Question } from "./builder";
import { dependencies } from "./versions";


// Group headings in the order they should appear in the Rancher install form.
// Questions are sorted by (group index, encounter order); this list — not the
// position of a field in the tree — controls group ordering.
export const GROUP_ORDER = [
  "API (required for web and API access)",
  "Web (required for web access)",
  "Authentication",
  "Mail (required for account verification)",
  "Storage",
  "CSAF (optional, for advisory generation)",
];

const G_API = "API (required for web and API access)";
const G_WEB = "Web (required for web access)";
const G_AUTH = "Authentication";
const G_MAIL = "Mail (required for account verification)";
const G_STORAGE = "Storage";
const G_CSAF = "Common Security Advisory Framework (CSAF) support (optional)";

// Reusable question fragments ------------------------------------------------

const ingressQuestion = (kind: "API" | "Web", group: string): Question => ({
  label: `${kind} Ingress Enabled`,
  group,
  required: true,
  default: true,
  showSubquestionIf: true,
});

// `additionalEnvs` lets operators inject extra env vars into a component's pod.
// Values are run through Helm's `tpl`, so they can reference other chart values.
const additionalEnvsComment = (target: string) =>
  `Allows to set additional environment variables on the ${target}\n` +
  `Expects "key: value" definitions.\n` +
  "The value is parsed through the `tpl` function, so it allows to reference other values\n" +
  "\n" +
  "Example:\n" +
  "additionalEnvs:\n" +
  '  TEST_CHART_VERSION: "{{ .Chart.Version }}"\n' +
  '  MY_ENV_VAR: "my-value"';

export const schema = {
  kratos: f(
    {
      image: {
        repository: dependencies.kratos.repo,
        tag: dependencies.kratos.tag,
        pullPolicy: "IfNotPresent",
      },
      webauthn: { enabled: false },
      password: {
        enabled: f(true, {
          question: {
            variable: "password",
            label: "Password Authentication Enabled",
            group: G_AUTH,
            type: "boolean",
            required: true,
            default: true,
          },
        }),
      },
      passkey: {
        enabled: f(true, {
          question: {
            variable: "passkey",
            label: "Passkey Authentication Enabled",
            group: G_AUTH,
            type: "boolean",
            required: true,
            default: true,
          },
        }),
      },
      totp: { enabled: false },
      verificationAfterSignUp: {
        enabled: true,
        required: f(false, {
          comment:
            "Forces email verification after sign up and on login, and shows an unverified-email banner in the web UI",
        }),
      },
      oidc: {
        enabled: false,
        // The commented example below documents the provider shape; it renders
        // as a comment block before `providers: []` in values.yaml.
        providers: f([], {
          comment:
            '- id: github\n  provider: github\n  clientId: "sample-client-id"\n  disableTicketSync: false\n  existingClientSecretName: github-client-secret # needs to contain key "secret"\n- id: gitlab\n  provider: gitlab\n  # optional, button text on the login page; markdown images with full URLs become the icon, a second image is used in dark mode\n  label: "![](https://devguard.example.com/assets/provider-icons/gitlab.svg) ![](https://devguard.example.com/assets/provider-icons/gitlab_w.svg) GitLab"\n  issuerUrl: https://gitlab.de\n  clientId: client-id\n  existingClientSecretName: gitlab-secret\n  existingAdminTokenSecretName: gitlab-admin-token # needs to contain key "token"\n  scope:\n    - read_user\n    - openid\n    - profile\n    - email\n- id: okta\n  provider: generic\n  claimsSource: userinfo # optional, default id_token; valid values: userinfo, id_token; Okta only serves email/profile via userinfo\ningressNamespaceSelectorKey: "role"\ningressNamespaceSelectorValue: "ingress"',
        }),
      },
      cleanup: f(
        {
          enabled: true,
          schedule: f("*/10 * * * *", {
            comment: "Default: every 10 minutes.",
          }),
        },
        { comment: "Cleans up expired flows" },
      ),
      useExistingSecret: f(false, {
        blankBefore: true,
        comment:
          'If set to "true", the user will be responsible to provide a secret for kratos.\nThis is useful for situations where the helm "lookup" function cannot be used (e.g. ArgoCD)\nRequirements for that secret:\n- the secret name must match "kratos"\n- a data entry named "secretsDefault" with the corresponding secret used for session signing as value\n- a data entry named "secretsCookie" with the corresponding secret used for cookie encryption as value\n- a data entry named "secretsCipher" with the corresponding secret used for cipher as value',
      }),
      additionalEnvs: f({}, {
        blankBefore: true,
        comment: additionalEnvsComment("kratos deployment"),
      }),
    },
    {
      comment:
        "Default values for devguard.\nThis is a YAML-formatted file.\nDeclare variables to be passed into templates.\n\n" +
        banner("Authentication Related Settings (Kratos)"),
    },
  ),

  mail: {
    existingSMTPConnectionUriSecret: f("", {
      comment:
        'needs to contain key: "uri". Format should be like: smtps://<user>@<your-domain.com>:<secret>@<mail-server.de>:465/?skip_ssl_verify=false',
      question: {
        label: "SMTP Connection URI Secret",
        group: G_MAIL,
        type: "string",
        required: true,
      },
    }),
    fromAddress: f("noreply@devguard.org", {
      question: {
        label: "SMTP From Address",
        group: G_MAIL,
        type: "string",
        required: true,
      },
    }),
    fromName: f("DevGuard", {
      question: {
        label: "SMTP From Name",
        group: G_MAIL,
        type: "string",
        required: true,
        default: "DevGuard",
      },
    }),
  },

  networkPolicy: f(
    { enabled: true },
    { blankBefore: true, comment: banner("Miscellaneous Settings") },
  ),

  kyvernoPolicy: f(
    {
      enabled: false,
      validationFailureAction: f("Audit", {
        comment:
          "Enforce blocks non-compliant pods; Audit only logs violations",
      }),
    },
    { blankBefore: true },
  ),

  api: f(
    {
      debug: f(
        {
          profile: f(false, {
            inline: 'set to "true" to enable pprof profiling endpoints on /debug/pprof',
          }),
        },
        {
          comment:
            'Gen a keypair using the devguard-cli gen-admin-key (https://github.com/l3montree-dev/devguard/blob/main/cmd/devguard-cli/commands/gen_admin_key.go)\ncommand. Place only the PUBLIC key here. The corresponding private key allows you access to the instance admin /admin dashboard. \nEnsure to keep the private key secret and secure. \nKeeping it empty disables admin endpoint access.\nadminPublicKey: ""',
        },
      ),
      replicaCount: 1,
      ciComponentBase: `https://gitlab.com/l3montree/devguard/-/raw/${dependencies.ciComponents.version}`,
      pdfGenerationApi: "",
      resources: {
        limits: { cpu: "2", memory: "2048Mi" },
        requests: { cpu: "100m", memory: "1024Mi" },
      },
      migrate: {
        resources: {
          limits: { cpu: "2", memory: "3048Mi" },
          requests: { cpu: "100m", memory: "1548Mi" },
        },
      },
      dependencyProxyBaseUrl: f(
        "https://api.main.devguard.org/api/v1/dependency-proxy",
        {
          comment:
            "Base URL of the dependency proxy"
        },
      ),
      dependencyProxyCache: {
        maxSizeMb: f(4096, {
          comment: "Maximum size (in MB) of the dependency proxy cache.",
        }),
      },
      csaf: {
        existingCsafSecretName: f("", {
          comment:
            '######## CSAF Keys\nneeds to contain keys: "passphrase", "privateKey", "publicKey", "fingerprint"\nthe openGpg keys need to be in pem format.\nGenerate keys: gpg --full-generate-key\nList key ids: gpg --list-secret-keys --keyid-format LONG\nExport public key: gpg --armor --export "$KEY_ID" > public.asc\nExport private key: gpg --armor --export-secret-keys "$KEY_ID" > private.asc\nGet fingerprint: gpg --fingerprint "$KEY_ID"\nkubectl create secret generic csaf-key-pair --from-file=privateKey=private.asc --from-file=publicKey=public.asc --from-literal=passphrase="..." --from-literal=fingerprint="1C10 446..." -n devguard\n###\nIf you don\'t want to use CSAF features, leave this as empty string.',
          question: {
            label: "CSAF Secret Name",
            group: G_CSAF,
            type: "string",
            required: false,
            default: "csaf-key-pair",
            description: "Follow instructions here: https://docs.devguard.org/how-to-guides/administration/deploy-with-helm/#optional-csaf-support\nThe name of the Kubernetes secret that contains the CSAF key pair and passphrase.",
          },
        }),
        aggregatorNamespace: f("", {
          inline: 'e.g. "example.com"',
          question: {
            label: "CSAF Aggregator Namespace",
            group: G_CSAF,
            type: "string",
            required: false,
            description: "The namespace (domain) of the CSAF aggregator (e.g. example.com).",
          },
        }),
        aggregatorName: f("", {
          inline: 'e.g. "Example GmbH"',
          question: {
            label: "CSAF Aggregator Name",
            group: G_CSAF,
            type: "string",
            required: false,
            description: "The name of the CSAF aggregator organization (e.g. Example GmbH).",
          },
        }),
        aggregatorContactDetails: f("", {
          inline: 'e.g. "csaf@example.com"',
          question: {
            label: "CSAF Aggregator Contact Details",
            group: G_CSAF,
            type: "string",
            required: false,
            description: "The contact details for the CSAF aggregator (e.g. csaf@example.com).",
          },
        }),
      },
      image: {
        repository: f(dependencies.api.repo, {
          comment:
            `Accepts either a full image string (e.g. ${dependencies.api.repo}:${dependencies.api.tag})\nor an object with repository/tag/digest/pullPolicy.`,
        }),
        pullPolicy: "IfNotPresent",
        tag: f(dependencies.api.tag, {
          comment:
            "Overrides the image tag whose default is the chart appVersion.",
        }),
      },
      imagePullSecrets: [],
      errorTracking: {
        dsn: f("", { comment: "https://<your-error-tracking-dsn>" }),
        environment: f("dev", { comment: "can be dev, stage or prod" }),
      },
      tracing: {
        enabled: false,
        sampleRate: f("0.1", {
          comment:
            "Fraction of requests to sample for distributed tracing (0.0 - 1.0)",
        }),
        otlpEndpoint: f("", {
          comment:
            "OTLP endpoint the sidecar collector forwards traces to, e.g. https://jaeger:4318",
        }),
        existingSecretName: f("", {
          comment:
            "Existing secret with basic auth credentials for the OTLP exporter (keys: username, password)",
        }),
        spanMetrics: {
          enabled: f(true, {
            comment:
              "Generate RED metrics from spans via the spanmetrics connector and expose them\nfor Prometheus on the sidecar's /metrics endpoint (port 8889).\nSet to false to only forward spans to otlpEndpoint: the connector aggregates in\nmemory and, under load or memory pressure (memory_limiter), applies backpressure\nto the whole traces pipeline, which can also stall the OTLP export.\nDisabling it drops the span-metrics service port and the ServiceMonitor endpoint\n(the Grafana span-metrics dashboard then has no data); otlpEndpoint must be set.",
          }),
          image: f(
            {
              repository: "otel/opentelemetry-collector-contrib",
              tag: "0.147.0",
            },
            {
              comment:
                "OTel Collector sidecar image — receives traces from the API on localhost:4317,\ngenerates span metrics (port 8889) and forwards traces to otlpEndpoint.",
            },
          ),
          histogram: {
            buckets: ["100us", "1ms", "2ms", "6ms", "10ms", "100ms", "250ms"],
          },
          dimensions: [
            { name: "http.method" },
            { name: "http.status_code" },
            { name: "http.route" },
          ],
          resources: {
            limits: { cpu: "200m", memory: "768Mi" },
            requests: { cpu: "50m", memory: "256Mi" },
          },
        },
      },
      intoto: {
        existingPrivateKeySecretName: f("", {
          comment:
            'Name of the secret holding the EC (prime256v1) private key (data key\n"privateKey") used to sign In-Toto attestations and SLSA build provenance.\nLeave empty (default) to have the chart generate and manage the key in a\nsecret named "ec-private-key"; the generated key is preserved across upgrades.\nSet it to the name of a secret you created yourself to bring your own key — the\nchart then only references that secret and generates nothing. This is also how\nto run the chart where the helm "lookup" function is unavailable (e.g. ArgoCD).\nThat secret must contain a data key "privateKey"; create one with:\nopenssl ecparam -name prime256v1 -genkey -noout -out private.ec.key\nkubectl create secret generic ec-private-key --from-file=privateKey=private.ec.key -n devguard',
        }),
      },
      instanceKey: {
        existingSecretName: f("", {
          comment:
            'Name of the secret holding the P-256 private key (data key "privateKey") that\nidentifies this instance at the exploitability exchange.\nLeave empty (default) to have the chart generate and manage the key in a\nsecret named "devguard-instance-key"; the generated key is preserved across upgrades.\nSet it to the name of a secret you created yourself to bring your own key — the\nchart then only references that secret and generates nothing. This is also how\nto run the chart where the helm "lookup" function is unavailable (e.g. ArgoCD).\nThe key may be PEM or the hex output of the devguard-cli gen-admin-key command; create one with:\nopenssl ecparam -name prime256v1 -genkey -noout -out instance.key\nkubectl create secret generic devguard-instance-key --from-file=privateKey=instance.key -n devguard',
        }),
      },
      riverUI: f(
        {
          enabled: false,
          image: {
            repository: dependencies.riverUI.repo,
            tag: dependencies.riverUI.tag,
            pullPolicy: "IfNotPresent",
          },
          resources: {
            limits: { cpu: "200m", memory: "256Mi" },
            requests: { cpu: "10m", memory: "32Mi" },
          },
        },
        {
          comment:
            "River UI - a dashboard for the background job queue of the API.\nIt is not exposed, reach it with:\nkubectl port-forward service/devguard-riverui-service 8080:8080\nIt can cancel, retry and delete jobs - only grant port-forward access to operators.",
        },
      ),
      slsa: f(
        {
          trustedIssuers: f([], {
            comment:
              "OIDC issuers whose CI workload identity tokens are accepted (e.g. https://gitlab.opencode.de).\nLeave empty to accept every https issuer - the issuer is recorded in the signed provenance\nand verifiers have to check it.",
          }),
          oidcAudience: f("", {
            comment:
              "Audience the workload identity tokens have to be issued for. Defaults to the public api url\n(web.devguardApiUrlPublicInternet) and must match devguard_api_url of the CI components.",
          }),
          rekorUrl: f("", {
            comment:
              "Rekor transparency log to upload the signed build provenance to (e.g. https://rekor.sigstore.dev).\nLeave empty to not upload it.",
          }),
        },
        {
          comment:
            "SLSA build provenance signing: CI jobs send their provenance together with their OIDC workload\nidentity token, DevGuard verifies the token and signs the provenance with the identity of the job.",
        },
      ),
      github: f(
        {
          enabled: false,
          appId: "abc",
          clientId: "",
          existingWebhookSecretSecretName: f("github-app-webhook-secret", {
            comment: 'needs to contain "webhookSecret"',
          }),
          existingPrivateKeySecretName: f("github-app-private-key", {
            comment: 'needs to contain key "privateKey"',
          }),
          existingClientSecretSecretName: f("github-app-client-secret", {
            comment: 'needs to contain key "secret", the same key the kratos oidc providers use',
          }),
        },
        { comment: "GitHub App Integration Settings" },
      ),
      ingress: f({
        enabled: f(true, {
          question: ingressQuestion("API", G_API),
        }),
        className: "",
        annotations: {},
        host: f("", {
          comment:
            "The API ingress host, served at path / (pathType Prefix).\nExample: api.devguard.example.com\nThe chart supports a single ingress host because the Rancher install form\ncannot address list entries like hosts[0] and the services do not support\npath prefixes. If you need multiple hosts or a path prefix, please open a\nticket describing your use case:\nhttps://github.com/l3montree-dev/devguard-helm-chart/issues\n\nLeft empty by default on purpose: this lets the deprecated `hosts` list\n(below) still take effect for values files written before the single-host\nmigration. A non-empty default here would silently override those hosts.\n\nDEPRECATED: the old `hosts` list form (`hosts: [{host, paths}]`) is still\nrendered for backwards compatibility, but is deprecated and will be removed in\nthe next major version. Migrate to the single `host` scalar above.",
          question: {
            label: "API Ingress Host",
            group: G_API,
            type: "hostname",
            required: true,
            subquestionOf: "api.ingress.enabled",
            description:
              "The hostname for the API ingress. This should be a fully qualified domain name (FQDN) that resolves to the IP address of the ingress controller (e.g. api.devguard.example.com).",
          },
        }),
        tls: f(false, {
          comment:
            "Set to true to serve the API ingress over TLS for the host above.\nThe certificate is read from the secret named by tlsSecretName.\n\nDEPRECATED: the old `tls` list form (`tls: [{hosts, secretName}]`) is still\nrendered for backwards compatibility, but is deprecated and will be removed in\nthe next major version. Migrate to the boolean above plus tlsSecretName.",
          question: {
            label: "API Ingress TLS Enabled",
            group: G_API,
            required: false,
            subquestionOf: "api.ingress.enabled",
            description: "Enable TLS for the API ingress.",
          },
        }),
        tlsSecretName: f("", {
          comment:
            'Name of the kubernetes.io/tls secret holding the certificate for the host\nabove. Leave empty to default to "devguard-api-tls" (e.g. as the target\nsecret of a cert-manager Certificate).',
        }),
        tlsExternal: f(false, {
          comment:
            "Set to true if TLS is terminated outside the cluster (e.g. by a load balancer\nwith a wildcard certificate). Requires tls=true: URLs still use https://, but\nno tls block is rendered, so no TLS secret is needed in the namespace.",
        }),
      }, { blankBefore: true }),
      podAnnotations: f({}, { blankBefore: true }),
      podLabels: {},
      nodeSelector: {},
      tolerations: [],
      affinity: {},
      autoscaling: {
        enabled: false,
        minReplicas: 1,
        maxReplicas: 100,
        targetCPUUtilizationPercentage: f(80, {
          inline: "targetMemoryUtilizationPercentage: 80",
        }),
      },
      useExistingEncryptionKeySecret: f(false, {
        blankBefore: true,
        comment:
          'If set to "true", the user will be responsible to provide a secret for the Encryption Key.\nThis is useful for situations where the helm "lookup" function cannot be used (e.g. ArgoCD)\nRequirements for that secret:\n- the secret name must match "devguard-encryption-key"\n- a data entry named "key" with the corresponding encryption key as value',
      }),
      useExistingPprofPasswordSecret: f(false, {
        blankBefore: true,
        comment:
          'If set to "true", the user will be responsible to provide a secret for the pprof password\nThis is useful for situations where the helm "lookup" function cannot be used (e.g. ArgoCD)\nRequirements for that secret:\n- the secret name must match "devguard-pprof-password"\n- a data entry named "password" with the corresponding pprof password as value',
      }),
      additionalEnvs: f({}, {
        blankBefore: true,
        comment: additionalEnvsComment("api deployment"),
      }),
    },
    { blankBefore: true, comment: banner("DevGuard API Settings") },
  ),

  web: f(
    {
      registrationEnabled: f(true, {
        comment: "needs to match the setting in the kratos.yaml",
      }),
      altcha: {
        enabled: f(false, {
          comment:
            "Proof-of-work challenge (ALTCHA) on login, registration, recovery and verification",
        }),
        existingSecretName: f("", {
          comment:
            "Existing secret with the ALTCHA HMAC secret (key: hmacSecret). If empty, the chart generates one.",
        }),
      },
      replicaCount: 1,
      resources: {
        limits: { cpu: "0.5", memory: "1024Mi" },
        requests: { cpu: "100m", memory: "128Mi" },
      },
      image: {
        repository: f(dependencies.web.repo, {
          comment:
            `Accepts either a full image string (e.g. ${dependencies.web.repo}:${dependencies.web.tag})\nor an object with repository/tag/digest/pullPolicy.`,
        }),
        pullPolicy: "IfNotPresent",
        tag: f(dependencies.web.tag, {
          comment:
            "Overrides the image tag whose default is the chart appVersion.",
        }),
      },
      imagePullSecrets: [],
      ciComponentBase: f(`https://gitlab.com/l3montree/devguard/-/raw/${dependencies.ciComponents.version}`, {
        blankBefore: true,
      }),
      devguardApiUrl: "http://devguard-api-service:8080",
      devguardApiUrlPublicInternet: "",
      privacyPolicyLink: "",
      termsOfUseLink: "",
      imprintLink: "",
      accountDeletionMail: "",
      githubAppName: "",
      themeJsUrl: f("", {
        comment: "Custom Theme URLs (leave empty to use default theme)",
      }),
      themeCssUrl: "",
      cspAllowSrc: f("", {
        comment:
          "Comma-separated origins added to every Content-Security-Policy directive (e.g. https://cdn.example.com,https://*.example.com). Bare hosts default to https://",
      }),
      errorTracking: {
        dsn: f("", { comment: "https://<your-error-tracking-dsn>" }),
      },
      additionalEnvs: f({}, {
        blankBefore: true,
        comment: additionalEnvsComment("web deployment"),
      }),
      ingress: f({
        enabled: f(true, {
          question: ingressQuestion("Web", G_WEB),
        }),
        className: "",
        annotations: {},
        host: f("", {
          comment:
            "The web ingress host, served at path / (pathType Prefix).\nExample: devguard.example.com\nThis host also drives the app's FRONTEND_URL (login/OAuth redirect target).\nThe chart supports a single ingress host because the Rancher install form\ncannot address list entries like hosts[0] and the services do not support\npath prefixes. If you need multiple hosts or a path prefix, please open a\nticket describing your use case:\nhttps://github.com/l3montree-dev/devguard-helm-chart/issues\n\nLeft empty by default on purpose: this lets the deprecated `hosts` list\n(below) still take effect for values files written before the single-host\nmigration. A non-empty default here would silently override those hosts and\nredirect users to the placeholder domain.\n\nDEPRECATED: the old `hosts` list form (`hosts: [{host, paths}]`) is still\nrendered for backwards compatibility, but is deprecated and will be removed in\nthe next major version. Migrate to the single `host` scalar above.",
          question: {
            label: "Web Ingress Host",
            group: G_WEB,
            type: "hostname",
            required: true,
            subquestionOf: "web.ingress.enabled",
            description:
              "The hostname for the web ingress. This should be a fully qualified domain name (FQDN) that resolves to the IP address of the ingress controller (e.g. web.devguard.example.com).",
          },
        }),
        tls: f(false, {
          comment:
            "Set to true to serve the web ingress over TLS for the host above.\nThe certificate is read from the secret named by tlsSecretName.\n\nDEPRECATED: the old `tls` list form (`tls: [{hosts, secretName}]`) is still\nrendered for backwards compatibility, but is deprecated and will be removed in\nthe next major version. Migrate to the boolean above plus tlsSecretName.",
          question: {
            label: "Web Ingress TLS Enabled",
            group: G_WEB,
            required: false,
            subquestionOf: "web.ingress.enabled",
            description: "Enable TLS for the web ingress.",
          },
        }),
        tlsSecretName: f("", {
          comment:
            'Name of the kubernetes.io/tls secret holding the certificate for the host\nabove. Leave empty to default to "devguard-web-tls" (e.g. as the target\nsecret of a cert-manager Certificate).',
        }),
        tlsExternal: f(false, {
          comment:
            "Set to true if TLS is terminated outside the cluster (e.g. by a load balancer\nwith a wildcard certificate). Requires tls=true: URLs still use https://, but\nno tls block is rendered, so no TLS secret is needed in the namespace.",
        }),
      }, { blankBefore: true }),
      podAnnotations: f({}, { blankBefore: true }),
      podLabels: {},
      nodeSelector: {},
      tolerations: [],
      affinity: {},
      autoscaling: {
        enabled: false,
        minReplicas: 1,
        maxReplicas: 100,
        targetCPUUtilizationPercentage: f(80, {
          inline: "targetMemoryUtilizationPercentage: 80",
        }),
      },
    },
    { blankBefore: true, comment: banner("DevGuard Web Frontend Settings") },
  ),

  postgresql: f(
    {
      enabled: f(true, {
        comment:
          "Deploy the bundled PostgreSQL StatefulSet, Service, PVC and init job.\nSet to false to use an external database — configure postgresql.external below.",
      }),
      priorityClassName: f("", {
        comment:
          "PriorityClass for the bundled PostgreSQL pod. Leave empty to use the\ncluster's default priority.",
      }),
      external: f(
        {
          host: "",
          port: 5432,
          sslMode: f("disable", {
            comment:
              "libpq sslmode for all DevGuard API and Kratos connections\n(disable, require, verify-ca, verify-full, ...).",
          }),
        },
        {
          blankBefore: true,
          comment:
            'Connection settings used by the API, Kratos and the Kratos cleanup job when\nenabled=false. Host is required in that case.\n\nWhat the external PostgreSQL (>= 16) must provide:\n- a "devguard" database owned by a "devguard" role\n- CREATE EXTENSION semver; on the "devguard" database. pg_semver is not part of\n  a stock postgres image and must be installed on the server beforehand\n- a "kratos" database owned by a "kratos" role, which needs USAGE and CREATE on\n  its public schema (Kratos runs its own migrations)\n- the passwords supplied through the usual secrets: "db-secret" key\n  "postgres-password" for the devguard role, "kratos-db-secret" key "password"\n  for the kratos role. Set useExistingSecret / useExistingKratosDatabaseSecret\n  to true and create both secrets yourself.',
        },
      ),
      image: {
        repository: f(dependencies.postgresql.repo, {
          comment:
            `Accepts either a full image string (e.g. ${dependencies.postgresql.repo}:${dependencies.postgresql.tag})\nor an object with repository/tag/digest/pullPolicy.\nPlease note: we are using a custom PostgreSQL image that has the required\nextensions pre-installed.`,
        }),
        pullPolicy: "IfNotPresent",
        tag: f(dependencies.postgresql.tag, {
          comment:
            "Overrides the image tag whose default is the chart appVersion.",
        }),
      },
      pvc: {
        size: "21Gi",
        storageClassName: f("", {
          comment:
            'StorageClass for the PostgreSQL data volume.\nLeave empty to use the cluster\'s default StorageClass.\nSet explicitly (e.g. "local-path", "longhorn") on clusters that\nhave no default StorageClass.',
          question: {
            label: "PostgreSQL StorageClass",
            description:
              "StorageClass for the PostgreSQL data volume. Leave empty to use the cluster's default StorageClass; set explicitly if your cluster has no default.",
            group: G_STORAGE,
            type: "storageclass",
            required: false,
          },
        }),
      },
      podAnnotations: {},
      config: {
        maxConnections: f("100", {
          comment:
            "Max number of concurrent connections. (change requires restart)",
        }),
        sharedBuffers: f("2GB", {
          comment: "Recommended: 25% of total RAM. (change requires restart)",
        }),
        effectiveCacheSize: f("6GB", {
          comment:
            "Hint to the query planner: shared_buffers + OS page cache. Rule of thumb: 75% of total RAM.\nDoes not allocate memory — only affects query planning decisions.",
        }),
        maintenanceWorkMem: f("512MB", {
          comment:
            "Memory for VACUUM, CREATE INDEX, ALTER TABLE. Recommended: 5–10% of total RAM.",
        }),
        workMem: f("32MB", {
          comment:
            "Per-sort / per-hash memory. Each query can use this multiple times.\nFormula: (RAM - sharedBuffers) / (maxConnections * 3) for worst-case safety.\nFor web workloads with low actual concurrency, 32–64MB is a good balance.",
        }),
        walBuffers: f("-1", {
          comment:
            "WAL write buffer. -1 = auto (1/32 of sharedBuffers). Only change if you see WAL write bottlenecks.",
        }),
        effectiveIoConcurrency: f("200", {
          comment:
            "Concurrent I/O requests for bitmap heap scans. SSD: 200, HDD: 2–4.\nNote: for network-attached volumes (EBS, GCP PD) the optimal value varies — tune if needed.",
        }),
        randomPageCost: f("1.1", {
          comment:
            "Planner cost for random page access relative to sequential. SSD: 1.1, HDD: 4.0 (default).",
        }),
        minWalSize: f("1GB", {
          comment:
            "Lower bound on WAL disk space retained. Prevents constant WAL recycling under write load.",
        }),
        maxWalSize: f("4GB", {
          comment:
            "Max WAL size before forcing a checkpoint. Higher = fewer checkpoints, more I/O smoothing.",
        }),
        maxWorkerProcesses: f("4", {
          comment:
            "Total background worker processes. Should not exceed CPU count. (change requires restart)",
        }),
        maxParallelWorkers: f("4", {
          comment:
            "Max parallel workers across all parallel operations. Should not exceed CPU count.",
        }),
        logMinDurationStatement: f("2s", {
          comment:
            "Log statements running at least this long. -1 disables. Goes to stderr, which `kubectl logs` on this container already captures.",
        }),
        extraConfig: f("", {
          comment:
            "Additional postgresql.conf lines, appended last - so they also override the settings above\n(e.g. max_parallel_workers_per_gather, which is otherwise fixed at 2).\nextraConfig: |\n  hash_mem_multiplier = 1.0\n  autovacuum_work_mem = 256MB",
        }),
      },
      shm: f(
        { sizeLimit: "2Gi" },
        {
          comment:
            "Shared memory size for /dev/shm. Should be at least as large as sharedBuffers.\nKubernetes caps /dev/shm at 64Mi by default — this overrides that limit.",
        },
      ),
      volumePermissions: f(
        {
          enabled: true,
          image: {
            repository: dependencies.postgresVolumePermissionImage.repo,
            tag: dependencies.postgresVolumePermissionImage.tag,
            pullPolicy: "IfNotPresent",
          },
          resources: {
            limits: { cpu: "100m", memory: "64Mi" },
            requests: { cpu: "10m", memory: "16Mi" },
          },
        },
        {
          comment:
            "An init container that chowns the data directory to UID/GID 999 before\npostgres starts. Required because the chart's postgresql image ships with\nUSER 999 baked in, which prevents the upstream entrypoint from chowning\nthe volume itself. On storage classes that mount volumes as root (e.g.\nAzure Disk on AKS, hostpath on minikube), this init container is what\nmakes the data dir writable by the postgres user.",
        },
      ),
      podSecurityContext: f(
        {},
        {
          comment:
            "Pod-level security context. fsGroup is left unset by default — the init\ncontainer above handles ownership. Set fsGroup if you need it for other\nreasons (e.g. shared sidecar access to the data volume).",
        },
      ),
      containerSecurityContext: f(
        {
          seccompProfile: { type: "RuntimeDefault" },
          allowPrivilegeEscalation: false,
          runAsNonRoot: true,
          runAsUser: 999,
          runAsGroup: 999,
          capabilities: { drop: ["ALL"] },
        },
        {
          comment:
            "Container-level security context for the postgresql container. Runs as\nUID 999 (matches the image's USER directive); the volume has already\nbeen chowned by the init container.",
        },
      ),
      resources: {
        limits: { cpu: "4000m", memory: "8024Mi" },
        requests: { cpu: "1000m", memory: "2056Mi" },
      },
      useExistingSecret: f(false, {
        blankBefore: true,
        comment:
          'If set to "true", the user will be responsible to provide a secret for the database.\nThis is useful for situations where the helm "lookup" function cannot be used (e.g. ArgoCD)\nRequirements for that secret:\n- the secret name must match "db-secret"\n- a data entry named "postgres-password" with the corresponding password for the "devguard" database user as value\n- a data entry named "password" with the corresponding password for the "postgres" admin user as value\n- a data entry named "replication-password" with the corresponding password for the replication user as value\n- a data entry named "postgres-exporter-dsn" with the value "postgresql://devguard:[POSTGRES-PASSWORD]@localhost:5432/devguard?sslmode=disable", where "[POSTGRES-PASSWORD]" matches the value from the "postgres-password" key',
      }),
      useExistingKratosDatabaseSecret: f(false, {
        blankBefore: true,
        comment:
          'If set to "true", the user will be responsible to provide a secret for the kratos database.\nThis is useful for situations where the helm "lookup" function cannot be used (e.g. ArgoCD)\nRequirements for that secret:\n- the secret name must match "kratos-db-secret"\n- a data entry named "password" with the corresponding password for the "kratos" database user as value',
      }),
      additionalEnvs: f({}, {
        blankBefore: true,
        comment: additionalEnvsComment("postgresql statefulset"),
      }),
    },
    { blankBefore: true, comment: banner("DevGuard PostgreSQL Database Settings") },
  ),

  observability: f(
    {
      serviceMonitor: {
        enabled: f(false, {
          comment: "Set to true if you have the Prometheus Operator installed",
        }),
        additionalLabels: f(
          {},
          {
            comment:
              "Labels added to every ServiceMonitor (used by Prometheus Operator to discover monitors)",
          },
        ),
        prometheusNamespace: f("monitoring", {
          comment:
            "Namespace where Prometheus is running — used to open NetworkPolicy egress",
        }),
        prometheusNamespaceSelectorKey: f("kubernetes.io/metadata.name", {
          comment:
            "Namespace selector key/value used in NetworkPolicy to allow Prometheus scraping",
        }),
        interval: "30s",
        scrapeTimeout: "10s",
      },
      grafanaDashboard: f(
        {
          enabled: f(false, {
            comment:
              "Set to true to deploy Grafana dashboard ConfigMaps for span metrics and postgresql\nRequires the Grafana sidecar to watch for ConfigMaps with the label you can configure below",
          }),
        },
        {
          trailingComment:
            'The label name which the Grafana sidecar is searching for. Defaults to "grafana_dashboard"\nlabelName: "grafana_dashboard"\nThe label value which the Grafana sidecar is searching for. Defaults to "1"\nlabelValue: "1"',
        },
      ),
      api: {
        metrics: {
          path: f("/api/v1/metrics", {
            comment:
              "Path of the metrics endpoint exposed by the DevGuard API",
          }),
        },
      },
      postgresql: {
        exporter: {
          image: {
            repository: dependencies.postgresExporter.repo,
            tag: dependencies.postgresExporter.tag,
            pullPolicy: "IfNotPresent",
          },
          containerSecurityContext: f(
            {
              seccompProfile: { type: "RuntimeDefault" },
              allowPrivilegeEscalation: false,
              runAsNonRoot: true,
              runAsUser: 65534,
              capabilities: { drop: ["ALL"] },
            },
            {
              comment:
                "Container-level security context for the postgres-exporter sidecar.",
            },
          ),
          resources: {
            limits: { cpu: "100m", memory: "128Mi" },
            requests: { cpu: "10m", memory: "32Mi" },
          },
        },
      },
    },
    { blankBefore: true, comment: banner("Observability Settings") },
  ),
};
