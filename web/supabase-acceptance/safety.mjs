import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const projectRoot = path.dirname(fileURLToPath(import.meta.url))
const configPath = path.join(projectRoot, 'supabase', 'config.toml')
const envPath = path.join(projectRoot, '.env.acceptance.local')
const expectedProjectId = 'robertos-place-acceptance'
const expectedPorts = {
  'api.port': 55321,
  'db.port': 55322,
  'db.shadow_port': 55320,
  'db.pooler.port': 55329,
  'studio.port': 55323,
  'local_smtp.port': 55324,
  'local_smtp.smtp_port': 55325,
  'local_smtp.pop3_port': 55326,
  'analytics.port': 55327,
  'analytics.vector_port': 55328,
  'edge_runtime.inspector_port': 8183,
}
const allowedEnvironmentKeys = new Set([
  'SUPABASE_ACCEPTANCE_PROJECT_ID',
  'SUPABASE_ACCEPTANCE_URL',
  'SUPABASE_ACCEPTANCE_PUBLISHABLE_KEY',
  'SUPABASE_ACCEPTANCE_DB_CONTAINER',
])
const forbiddenServiceRoleKeys = [
  'SERVICE_ROLE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ACCEPTANCE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
]
const inheritedSupabaseTargetPattern = /^(?:NEXT_PUBLIC_)?SUPABASE_(?=.*(?:URL|HOST|PORT|KEY|TOKEN|PASSWORD|SECRET|PROJECT|REF)).+$/i
const inheritedPostgresTargetPattern = /^PG(?:HOST|HOSTADDR|PORT|DATABASE|USER|PASSWORD|PASSFILE|SERVICE|SERVICEFILE|OPTIONS|SSLMODE|GSSENCMODE|CHANNELBINDING|TARGETSESSIONATTRS|CONNECT_TIMEOUT|REQUIRESSL|KRBSRVNAME|APPNAME)$/i
const inheritedDatabaseUrlPattern = /^(?:DATABASE_URL|DIRECT_URL|POSTGRES_URL|POSTGRESQL_URL|SUPABASE_DB_URL|SHADOW_DATABASE_URL)$/i
const inheritedDatabaseCredentialPattern = /^(?:DB|POSTGRES|POSTGRESQL)_(?:HOST|HOSTADDR|PORT|DATABASE|DB|NAME|USER|PASSWORD|PASS|URL)$/i
const inheritedPostgresCredentialPattern = /^POSTGRES(?:QL)?_(?:HOST|PORT|DB|DATABASE|USER|PASSWORD|PASS|URL|SSL|SSLMODE)$/i
const inheritedDockerTargetPattern = /^DOCKER_(?:HOST|CONTEXT|TLS_VERIFY|CERT_PATH|CONFIG)$/i
const forbiddenInheritedSupabaseNames = new Set([
  'SUPABASE_PROFILE',
  'SUPABASE_STACK',
  'SUPABASE_EXPERIMENTAL_STACK',
  'API_URL',
  'DB_URL',
  'STUDIO_URL',
  'INBUCKET_URL',
  'GRAPHQL_URL',
  'JWT_SECRET',
  'ANON_KEY',
  'PUBLISHABLE_KEY',
  'SECRET_KEY',
  'SUPABASE_DB_CONTAINER',
])

function stop(message) {
  throw new Error(`[acceptance safety] ${message}`)
}

function parseConfigScalar(rawValue, lineNumber) {
  const value = rawValue.replace(/\s+#.*$/, '').trim()
  if (!value) stop(`Supabase config has an empty value on line ${lineNumber}.`)

  try {
    if (value.startsWith('"') || value.startsWith('[')) return JSON.parse(value)
    if (value.startsWith("'")) {
      if (!value.endsWith("'")) throw new Error('Unclosed literal string')
      return value.slice(1, -1)
    }
    if (value === 'true') return true
    if (value === 'false') return false
    if (/^-?\d+$/.test(value)) return Number(value)
  } catch (error) {
    stop(`Supabase config value on line ${lineNumber} is invalid: ${error.message}`)
  }

  stop(`Supabase config uses an unsupported value on line ${lineNumber}.`)
}

function readConfig() {
  let content
  try {
    content = fs.readFileSync(configPath, 'utf8')
  } catch {
    stop(`Acceptance config is missing or unreadable: ${configPath}`)
  }

  const values = new Map()
  let section = ''
  for (const [index, rawLine] of content.split(/\r?\n/).entries()) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue

    const sectionMatch = line.match(/^\[([a-zA-Z0-9_.-]+)\]$/)
    if (sectionMatch) {
      section = sectionMatch[1]
      continue
    }

    const assignment = line.match(/^([a-zA-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (!assignment) stop(`Cannot parse Supabase config line ${index + 1}.`)
    const key = section ? `${section}.${assignment[1]}` : assignment[1]
    if (values.has(key)) stop(`Supabase config defines ${key} more than once.`)
    values.set(key, parseConfigScalar(assignment[2], index + 1))
  }

  if (values.get('project_id') !== expectedProjectId) {
    stop(`Expected config project_id=${expectedProjectId}; refusing any other project.`)
  }
  for (const [key, expected] of Object.entries(expectedPorts)) {
    if (values.get(key) !== expected) {
      stop(`Expected ${key}=${expected}; config currently has ${String(values.get(key))}.`)
    }
  }
  for (const key of [
    'api.enabled',
    'auth.enabled',
    'realtime.enabled',
    'storage.enabled',
    'studio.enabled',
    'local_smtp.enabled',
    'edge_runtime.enabled',
    'analytics.enabled',
    'db.pooler.enabled',
  ]) {
    if (values.get(key) !== true) stop(`Acceptance config must keep ${key}=true.`)
  }
  const apiTlsEnabled = values.get('api.tls.enabled')
  if (apiTlsEnabled !== undefined && apiTlsEnabled !== false) {
    stop('Acceptance API must use plain HTTP for its exact loopback URL.')
  }
  if (values.get('db.pooler.pool_mode') !== 'transaction') {
    stop('Acceptance pooler must use transaction mode for the configured runtime port mapping.')
  }

  return values
}

function readAcceptanceEnvironment() {
  let content
  try {
    content = fs.readFileSync(envPath, 'utf8')
  } catch {
    stop('Required supabase-acceptance/.env.acceptance.local is missing or unreadable; no fallback env files are used.')
  }

  const values = new Map()
  for (const [index, rawLine] of content.split(/\r?\n/).entries()) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue

    const assignment = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/)
    if (!assignment) stop(`Invalid acceptance environment entry on line ${index + 1}.`)
    const [, key, rawValue] = assignment
    if (!allowedEnvironmentKeys.has(key)) {
      stop(`Unexpected variable ${key} in acceptance env file; only dedicated acceptance variables are allowed.`)
    }
    if (values.has(key)) stop(`Acceptance env file defines ${key} more than once.`)

    let value = rawValue.trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (!value) stop(`Acceptance environment variable ${key} is empty.`)
    values.set(key, value)
  }

  for (const key of allowedEnvironmentKeys) {
    if (!values.has(key)) stop(`Required acceptance environment variable ${key} is missing.`)
  }
  for (const key of forbiddenServiceRoleKeys) {
    if (values.has(key) || process.env[key]) {
      stop(`${key} must not be provided; the acceptance suites use only a publishable key.`)
    }
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (!value) continue
    if (inheritedSupabaseTargetPattern.test(key)
        || inheritedPostgresTargetPattern.test(key)
        || inheritedDatabaseUrlPattern.test(key)
        || inheritedDatabaseCredentialPattern.test(key)
        || inheritedPostgresCredentialPattern.test(key)
        || inheritedDockerTargetPattern.test(key)
        || forbiddenInheritedSupabaseNames.has(key.toUpperCase())
        || key.toUpperCase().startsWith('SUPABASE_ACCEPTANCE_')) {
      stop(`Inherited target/credential variable ${key} is not allowed; acceptance values must come from .env.acceptance.local.`)
    }
  }

  return values
}

function verifyLocalDockerContext() {
  const current = spawnSync('docker', ['context', 'show'], {
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
  })
  if (current.error || current.status !== 0 || !current.stdout.trim()) {
    stop('Cannot identify the selected Docker context; refusing to inspect any database container.')
  }

  const context = spawnSync('docker', ['context', 'inspect', current.stdout.trim()], {
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
  })
  if (context.error || context.status !== 0) {
    stop('Cannot inspect the selected Docker context; refusing remote or unknown database targets.')
  }

  try {
    const metadata = JSON.parse(context.stdout)
    const endpoint = metadata?.[0]?.Endpoints?.docker?.Host
    if (typeof endpoint !== 'string'
        || !(endpoint.startsWith('npipe://') || endpoint.startsWith('unix://'))) {
      stop('Docker must use a local named-pipe or Unix-socket endpoint; remote Docker contexts are rejected.')
    }
  } catch (error) {
    if (error.message.startsWith('[acceptance safety]')) throw error
    stop('Docker returned invalid context metadata; refusing to inspect any database container.')
  }
}

function expectedRuntimeContainers(config) {
  const projectId = expectedProjectId
  const name = (suffix) => `supabase_${suffix}_${projectId}`
  const expected = new Map([
    [name('db'), { required: true, bindings: { '5432/tcp': config.get('db.port') } }],
    [name('kong'), { required: true, bindings: { '8000/tcp': config.get('api.port') } }],
    [name('auth'), { required: true, bindings: {} }],
    [name('inbucket'), {
      required: true,
      bindings: {
        '8025/tcp': config.get('local_smtp.port'),
        '1025/tcp': config.get('local_smtp.smtp_port'),
        '1110/tcp': config.get('local_smtp.pop3_port'),
      },
    }],
    [name('realtime'), { required: true, bindings: {} }],
    [name('rest'), { required: true, bindings: {} }],
    [name('storage'), { required: true, bindings: {} }],
    [name('pg_meta'), { required: true, bindings: {} }],
    [name('studio'), { required: true, bindings: { '3000/tcp': config.get('studio.port') } }],
    [name('edge_runtime'), { required: true, bindings: {} }],
    [name('analytics'), { required: true, bindings: { '4000/tcp': config.get('analytics.port') } }],
    [name('vector'), { required: true, bindings: {} }],
    [name('pooler'), { required: true, bindings: { '6543/tcp': config.get('db.pooler.port') } }],
    [name('imgproxy'), {
      required: config.get('storage.image_transformation.enabled') === true,
      bindings: {},
    }],
  ])

  return expected
}

function verifyPortBindings(container, expectedBindings) {
  const hostConfigPorts = container.HostConfig?.PortBindings || {}
  const rawRuntimePorts = container.NetworkSettings?.Ports
  if ((rawRuntimePorts == null && Object.keys(expectedBindings).length > 0)
      || (rawRuntimePorts != null && typeof rawRuntimePorts !== 'object')) {
    stop(`Docker inspection omitted port-binding data for ${container.Name || 'an acceptance container'}.`)
  }
  const runtimePorts = rawRuntimePorts || {}

  const verifyBindings = (ports, source) => {
    for (const [containerPort, rawBindings] of Object.entries(ports)) {
      if (rawBindings == null) continue
      if (!Array.isArray(rawBindings)) {
        stop(`Docker returned incomplete ${source} bindings for ${container.Name} (${containerPort}).`)
      }

      for (const binding of rawBindings) {
        const expectedHostPort = expectedBindings[containerPort]
        if (expectedHostPort === undefined) {
          stop(`Unexpected published port ${containerPort} on ${container.Name}.`)
        }
        if (binding.HostPort !== String(expectedHostPort)
            || !['127.0.0.1', '::1'].includes(binding.HostIp)) {
          stop(`${container.Name} ${containerPort} must bind only to loopback host port ${expectedHostPort}.`)
        }
      }
    }
  }

  verifyBindings(hostConfigPorts, 'configured')
  verifyBindings(runtimePorts, 'active')

  for (const [containerPort, hostPort] of Object.entries(expectedBindings)) {
    const configured = hostConfigPorts[containerPort]
    const active = runtimePorts[containerPort]
    if (!Array.isArray(configured) || configured.length === 0
        || !Array.isArray(active) || active.length === 0) {
      stop(`Required runtime binding ${containerPort} -> ${hostPort} is missing on ${container.Name}.`)
    }
  }
}

function inspectAcceptanceContainers(config) {
  const list = spawnSync('docker', [
    'ps',
    '--quiet',
    '--filter',
    `label=com.supabase.cli.project=${expectedProjectId}`,
  ], {
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
  })
  if (list.error || list.status !== 0) {
    stop('Cannot list running containers for the acceptance project; refusing to continue.')
  }

  const ids = list.stdout.split(/\r?\n/).map((id) => id.trim()).filter(Boolean)
  if (ids.length === 0 || new Set(ids).size !== ids.length) {
    stop('Docker returned no running acceptance containers or an ambiguous container list.')
  }

  const result = spawnSync('docker', ['inspect', '--type', 'container', ...ids], {
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
  })
  if (result.error || result.status !== 0) {
    stop('Cannot inspect every running acceptance container; refusing to trust partial metadata.')
  }

  let containers
  try {
    containers = JSON.parse(result.stdout)
  } catch {
    stop('Docker returned malformed container inspection data for the acceptance project.')
  }
  if (!Array.isArray(containers) || containers.length !== ids.length) {
    stop('Docker returned incomplete container inspection data for the acceptance project.')
  }

  const expected = expectedRuntimeContainers(config)
  const found = new Map()
  for (const container of containers) {
    const name = typeof container.Name === 'string' ? container.Name.replace(/^\//, '') : ''
    const labels = container.Config?.Labels || {}
    const definition = expected.get(name)
    if (!definition) {
      stop(`Container ${name || '(unnamed)'} is not a recognized Supabase service for ${expectedProjectId}.`)
    }
    if (labels['com.supabase.cli.project'] !== expectedProjectId
        || labels['com.docker.compose.project'] !== expectedProjectId
        || labels['com.supabase.cli.workdir'] == null
        || path.resolve(labels['com.supabase.cli.workdir']) !== path.resolve(projectRoot)) {
      stop(`Container ${name} has missing or mismatched acceptance project/workdir labels.`)
    }
    if (container.State?.Running !== true || found.has(name)) {
      stop(`Container ${name} is not a unique running acceptance-project service.`)
    }

    found.set(name, container)
    verifyPortBindings(container, definition.bindings)
  }

  for (const [name, definition] of expected) {
    if (definition.required && !found.has(name)) {
      stop(`Required acceptance service container ${name} is missing or not running.`)
    }
  }

  const projectId = expectedProjectId
  const portOwners = new Map([
    [config.get('db.port'), `supabase_db_${projectId}`],
    [config.get('api.port'), `supabase_kong_${projectId}`],
    [config.get('db.pooler.port'), `supabase_pooler_${projectId}`],
    [config.get('studio.port'), `supabase_studio_${projectId}`],
    [config.get('local_smtp.port'), `supabase_inbucket_${projectId}`],
    [config.get('local_smtp.smtp_port'), `supabase_inbucket_${projectId}`],
    [config.get('local_smtp.pop3_port'), `supabase_inbucket_${projectId}`],
    [config.get('analytics.port'), `supabase_analytics_${projectId}`],
  ])

  for (const port of new Set(Object.values(expectedPorts))) {
    const portCheck = spawnSync('docker', ['ps', '--quiet', '--filter', `publish=${port}`], {
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    })
    if (portCheck.error || portCheck.status !== 0) {
      stop(`Cannot verify Docker ownership of reserved host port ${port}.`)
    }

    const owners = portCheck.stdout.split(/\r?\n/).map((id) => id.trim()).filter(Boolean)
    const expectedName = portOwners.get(port)
    if (!expectedName && owners.length > 0) {
      stop(`Reserved but unpublished acceptance port ${port} is occupied by a Docker container.`)
    }
    if (expectedName) {
      const expectedContainer = found.get(expectedName)
      if (!expectedContainer?.Id
          || owners.length !== 1
          || !expectedContainer.Id.startsWith(owners[0])) {
        stop(`Host port ${port} is not exclusively published by acceptance container ${expectedName}.`)
      }
    }
  }
}

function validatePublishableKey(key) {
  if (key.startsWith('sb_secret_')) stop('A secret/service key was supplied instead of a publishable key.')

  const parts = key.split('.')
  if (parts.length === 3) {
    try {
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      if (claims.role !== 'anon') stop('JWT key must have the anon role; elevated keys are not accepted.')
    } catch (error) {
      if (error.message.startsWith('[acceptance safety]')) throw error
      stop('Publishable JWT is malformed or has no verifiable anon role.')
    }
    return
  }

  if (!key.startsWith('sb_publishable_')) {
    stop('Publishable key must be an anon JWT or an sb_publishable_ key.')
  }
}

async function verifyApiKey(apiUrl, key) {
  let response
  try {
    response = await fetch(`${apiUrl}/auth/v1/settings`, {
      headers: { apikey: key },
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    stop('Acceptance Auth endpoint is unreachable; the configured API/key cannot be verified.')
  }
  if (!response.ok) {
    stop(`Acceptance Auth rejected the configured publishable key (HTTP ${response.status}).`)
  }
}

export async function assertAcceptanceEnvironment() {
  const config = readConfig()
  const environment = readAcceptanceEnvironment()
  const apiPort = config.get('api.port')
  const expectedUrl = `http://127.0.0.1:${apiPort}`
  const apiUrl = environment.get('SUPABASE_ACCEPTANCE_URL')
  let parsedUrl
  try {
    parsedUrl = new URL(apiUrl)
  } catch {
    stop('SUPABASE_ACCEPTANCE_URL is not a valid URL.')
  }

  if (apiUrl !== expectedUrl
      || parsedUrl.protocol !== 'http:'
      || parsedUrl.hostname !== '127.0.0.1'
      || parsedUrl.port !== String(apiPort)
      || parsedUrl.username
      || parsedUrl.password
      || parsedUrl.pathname !== '/'
      || parsedUrl.search
      || parsedUrl.hash) {
    stop(`SUPABASE_ACCEPTANCE_URL must exactly equal ${expectedUrl}; remote, development, and alternate-port targets are rejected.`)
  }

  const projectId = environment.get('SUPABASE_ACCEPTANCE_PROJECT_ID')
  if (projectId !== expectedProjectId) {
    stop(`SUPABASE_ACCEPTANCE_PROJECT_ID must exactly equal ${expectedProjectId}.`)
  }

  const databaseContainer = `supabase_db_${projectId}`
  if (environment.get('SUPABASE_ACCEPTANCE_DB_CONTAINER') !== databaseContainer
      || databaseContainer === 'supabase_db_web') {
    stop(`SUPABASE_ACCEPTANCE_DB_CONTAINER must exactly equal ${databaseContainer}; development containers are rejected.`)
  }

  const apiKey = environment.get('SUPABASE_ACCEPTANCE_PUBLISHABLE_KEY')
  validatePublishableKey(apiKey)
  verifyLocalDockerContext()
  inspectAcceptanceContainers(config)
  await verifyApiKey(apiUrl, apiKey)

  return Object.freeze({
    projectId,
    apiUrl,
    publishableKey: apiKey,
    databaseContainer,
    ports: Object.freeze({ ...expectedPorts }),
  })
}
