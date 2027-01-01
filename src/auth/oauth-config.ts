/**
 * OAuth Configuration Module
 *
 * This module contains all OAuth-related configuration for the Firebase Auth Emulator.
 * It provides:
 * - OAuthProviderConfig interface for type-safe provider configurations
 * - Default provider configurations for supported OAuth providers
 * - Configuration validation functions
 * - Environment variable mapping for runtime configuration
 */

// ============================================================================
// Types & Interfaces
// ============================================================================

/**
 * OAuth Provider Configuration
 *
 * Defines the configuration structure for an OAuth provider.
 */
export interface OAuthProviderConfig {
  /** Short provider name (e.g., 'google', 'microsoft') */
  name: string

  /** Firebase provider ID (e.g., 'google.com', 'microsoft.com') */
  providerId: string

  /** Display name for the provider */
  displayName: string

  /** OAuth authorization endpoint URL */
  authorizationEndpoint: string

  /** OAuth token endpoint URL */
  tokenEndpoint: string

  /** User info endpoint URL (optional) */
  userInfoEndpoint?: string

  /** Default scopes for this provider */
  defaultScopes: string[]

  /** Whether this provider is enabled */
  enabled: boolean

  /** Provider-specific settings */
  settings?: Record<string, unknown>
}

/**
 * WorkOS Configuration
 *
 * Configuration for WorkOS SSO integration.
 */
export interface WorkOSConfig {
  /** WorkOS API base URL */
  apiBaseUrl: string

  /** WorkOS authorization endpoint */
  authorizationEndpoint: string

  /** WorkOS token endpoint */
  tokenEndpoint: string

  /** WorkOS client ID (from environment) */
  clientId?: string

  /** WorkOS client secret (from environment) */
  clientSecret?: string
}

/**
 * OAuth Configuration
 *
 * Top-level configuration for OAuth functionality.
 */
export interface OAuthConfig {
  /** Firebase project ID */
  projectId: string

  /** Default redirect URI for callbacks */
  defaultRedirectUri: string

  /** OAuth state expiration time in milliseconds */
  stateExpirationMs: number

  /** Refresh token expiration time in milliseconds */
  refreshTokenExpirationMs: number

  /** WorkOS configuration */
  workos: WorkOSConfig

  /** Configured OAuth providers */
  providers: Map<string, OAuthProviderConfig>
}

// ============================================================================
// Constants
// ============================================================================

/** List of supported OAuth providers */
export const SUPPORTED_PROVIDERS = ['google', 'microsoft', 'okta', 'github', 'apple'] as const

export type SupportedProvider = (typeof SUPPORTED_PROVIDERS)[number]

/** OAuth state expiration time (10 minutes) */
export const STATE_EXPIRATION_MS = 10 * 60 * 1000

/** Refresh token expiration time (30 days) */
export const REFRESH_TOKEN_EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000

/** Default token expiration time (1 hour) */
export const TOKEN_EXPIRATION_SECONDS = 3600

// ============================================================================
// Provider ID Mapping
// ============================================================================

/**
 * Maps short provider names to Firebase provider IDs
 *
 * @example
 * PROVIDER_ID_MAP['google'] // 'google.com'
 * PROVIDER_ID_MAP['okta']   // 'oidc.okta'
 */
export const PROVIDER_ID_MAP: Record<string, string> = {
  google: 'google.com',
  microsoft: 'microsoft.com',
  okta: 'oidc.okta',
  github: 'github.com',
  apple: 'apple.com',
}

/**
 * Gets the Firebase provider ID for a given provider name
 *
 * @param provider - Short provider name (e.g., 'google')
 * @returns Firebase provider ID (e.g., 'google.com')
 */
export function getProviderId(provider: string): string {
  return PROVIDER_ID_MAP[provider] || `${provider}.com`
}

// ============================================================================
// Default Provider Configurations
// ============================================================================

/**
 * Default OAuth provider configurations
 */
export const DEFAULT_PROVIDER_CONFIGS: Record<SupportedProvider, OAuthProviderConfig> = {
  google: {
    name: 'google',
    providerId: 'google.com',
    displayName: 'Google',
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    userInfoEndpoint: 'https://www.googleapis.com/oauth2/v3/userinfo',
    defaultScopes: ['openid', 'email', 'profile'],
    enabled: true,
  },
  microsoft: {
    name: 'microsoft',
    providerId: 'microsoft.com',
    displayName: 'Microsoft',
    authorizationEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    userInfoEndpoint: 'https://graph.microsoft.com/v1.0/me',
    defaultScopes: ['openid', 'email', 'profile', 'User.Read'],
    enabled: true,
  },
  okta: {
    name: 'okta',
    providerId: 'oidc.okta',
    displayName: 'Okta',
    authorizationEndpoint: '', // Requires domain configuration
    tokenEndpoint: '', // Requires domain configuration
    userInfoEndpoint: '', // Requires domain configuration
    defaultScopes: ['openid', 'email', 'profile'],
    enabled: true,
    settings: {
      requiresDomain: true,
    },
  },
  github: {
    name: 'github',
    providerId: 'github.com',
    displayName: 'GitHub',
    authorizationEndpoint: 'https://github.com/login/oauth/authorize',
    tokenEndpoint: 'https://github.com/login/oauth/access_token',
    userInfoEndpoint: 'https://api.github.com/user',
    defaultScopes: ['read:user', 'user:email'],
    enabled: true,
  },
  apple: {
    name: 'apple',
    providerId: 'apple.com',
    displayName: 'Apple',
    authorizationEndpoint: 'https://appleid.apple.com/auth/authorize',
    tokenEndpoint: 'https://appleid.apple.com/auth/token',
    defaultScopes: ['name', 'email'],
    enabled: true,
    settings: {
      responseMode: 'form_post',
    },
  },
}

// ============================================================================
// WorkOS Configuration
// ============================================================================

/**
 * Default WorkOS configuration
 */
export const DEFAULT_WORKOS_CONFIG: WorkOSConfig = {
  apiBaseUrl: 'https://api.workos.com',
  authorizationEndpoint: 'https://api.workos.com/sso/authorize',
  tokenEndpoint: 'https://api.workos.com/sso/token',
  clientId: undefined,
  clientSecret: undefined,
}

// ============================================================================
// Environment Variable Mapping
// ============================================================================

/**
 * Environment variable names for OAuth configuration
 */
export const ENV_VARS = {
  /** Firebase project ID */
  FIREBASE_PROJECT_ID: 'FIREBASE_PROJECT_ID',

  /** WorkOS client ID */
  WORKOS_CLIENT_ID: 'WORKOS_CLIENT_ID',

  /** WorkOS client secret */
  WORKOS_CLIENT_SECRET: 'WORKOS_CLIENT_SECRET',

  /** WorkOS API key */
  WORKOS_API_KEY: 'WORKOS_API_KEY',

  /** OAuth redirect URI override */
  OAUTH_REDIRECT_URI: 'OAUTH_REDIRECT_URI',

  /** Okta domain (for Okta provider) */
  OKTA_DOMAIN: 'OKTA_DOMAIN',
} as const

/**
 * Gets configuration values from environment variables
 */
export function getEnvConfig(): {
  projectId: string
  workosClientId?: string
  workosClientSecret?: string
  workosApiKey?: string
  oauthRedirectUri?: string
  oktaDomain?: string
} {
  return {
    projectId: process.env[ENV_VARS.FIREBASE_PROJECT_ID] || 'test-project',
    workosClientId: process.env[ENV_VARS.WORKOS_CLIENT_ID],
    workosClientSecret: process.env[ENV_VARS.WORKOS_CLIENT_SECRET],
    workosApiKey: process.env[ENV_VARS.WORKOS_API_KEY],
    oauthRedirectUri: process.env[ENV_VARS.OAUTH_REDIRECT_URI],
    oktaDomain: process.env[ENV_VARS.OKTA_DOMAIN],
  }
}

// ============================================================================
// Configuration Validation
// ============================================================================

/**
 * Validation result for configuration
 */
export interface ConfigValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
}

/**
 * Validates a provider configuration
 *
 * @param config - Provider configuration to validate
 * @returns Validation result with errors and warnings
 */
export function validateProviderConfig(config: OAuthProviderConfig): ConfigValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  // Required fields
  if (!config.name) {
    errors.push('Provider name is required')
  }

  if (!config.providerId) {
    errors.push('Provider ID is required')
  }

  if (!config.displayName) {
    errors.push('Display name is required')
  }

  // Endpoint validation (skip for providers that require domain configuration)
  const requiresDomain = config.settings?.requiresDomain === true

  if (!requiresDomain) {
    if (!config.authorizationEndpoint) {
      errors.push('Authorization endpoint is required')
    } else if (!isValidUrl(config.authorizationEndpoint)) {
      errors.push('Authorization endpoint must be a valid URL')
    }

    if (!config.tokenEndpoint) {
      errors.push('Token endpoint is required')
    } else if (!isValidUrl(config.tokenEndpoint)) {
      errors.push('Token endpoint must be a valid URL')
    }
  }

  if (config.userInfoEndpoint && !isValidUrl(config.userInfoEndpoint)) {
    errors.push('User info endpoint must be a valid URL')
  }

  // Scopes validation
  if (!config.defaultScopes || config.defaultScopes.length === 0) {
    warnings.push('No default scopes configured')
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * Validates WorkOS configuration
 *
 * @param config - WorkOS configuration to validate
 * @returns Validation result with errors and warnings
 */
export function validateWorkOSConfig(config: WorkOSConfig): ConfigValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!config.apiBaseUrl) {
    errors.push('WorkOS API base URL is required')
  } else if (!isValidUrl(config.apiBaseUrl)) {
    errors.push('WorkOS API base URL must be a valid URL')
  }

  if (!config.authorizationEndpoint) {
    errors.push('WorkOS authorization endpoint is required')
  } else if (!isValidUrl(config.authorizationEndpoint)) {
    errors.push('WorkOS authorization endpoint must be a valid URL')
  }

  if (!config.tokenEndpoint) {
    errors.push('WorkOS token endpoint is required')
  } else if (!isValidUrl(config.tokenEndpoint)) {
    errors.push('WorkOS token endpoint must be a valid URL')
  }

  // Client credentials warnings
  if (!config.clientId) {
    warnings.push('WorkOS client ID not configured - using emulator mode')
  }

  if (!config.clientSecret) {
    warnings.push('WorkOS client secret not configured - using emulator mode')
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * Validates the complete OAuth configuration
 *
 * @param config - OAuth configuration to validate
 * @returns Validation result with errors and warnings
 */
export function validateOAuthConfig(config: OAuthConfig): ConfigValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  // Validate project ID
  if (!config.projectId) {
    errors.push('Project ID is required')
  }

  // Validate redirect URI
  if (config.defaultRedirectUri && !isValidUrl(config.defaultRedirectUri)) {
    errors.push('Default redirect URI must be a valid URL')
  }

  // Validate WorkOS config
  const workosValidation = validateWorkOSConfig(config.workos)
  errors.push(...workosValidation.errors)
  warnings.push(...workosValidation.warnings)

  // Validate provider configs
  for (const [name, providerConfig] of config.providers) {
    const providerValidation = validateProviderConfig(providerConfig)
    if (!providerValidation.valid) {
      errors.push(`Provider '${name}': ${providerValidation.errors.join(', ')}`)
    }
    warnings.push(...providerValidation.warnings.map((w) => `Provider '${name}': ${w}`))
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

// ============================================================================
// Configuration Builder
// ============================================================================

/**
 * Creates the default OAuth configuration
 *
 * @returns Default OAuth configuration with environment overrides
 */
export function createDefaultOAuthConfig(): OAuthConfig {
  const env = getEnvConfig()

  // Build WorkOS config with environment overrides
  const workosConfig: WorkOSConfig = {
    ...DEFAULT_WORKOS_CONFIG,
    clientId: env.workosClientId,
    clientSecret: env.workosClientSecret,
  }

  // Build provider configs map
  const providers = new Map<string, OAuthProviderConfig>()
  for (const provider of SUPPORTED_PROVIDERS) {
    const config = { ...DEFAULT_PROVIDER_CONFIGS[provider] }

    // Apply Okta domain if configured
    if (provider === 'okta' && env.oktaDomain) {
      config.authorizationEndpoint = `https://${env.oktaDomain}/oauth2/v1/authorize`
      config.tokenEndpoint = `https://${env.oktaDomain}/oauth2/v1/token`
      config.userInfoEndpoint = `https://${env.oktaDomain}/oauth2/v1/userinfo`
    }

    providers.set(provider, config)
  }

  return {
    projectId: env.projectId,
    defaultRedirectUri: env.oauthRedirectUri || 'http://localhost:3000/auth/callback',
    stateExpirationMs: STATE_EXPIRATION_MS,
    refreshTokenExpirationMs: REFRESH_TOKEN_EXPIRATION_MS,
    workos: workosConfig,
    providers,
  }
}

/**
 * Gets a provider configuration by name
 *
 * @param config - OAuth configuration
 * @param provider - Provider name
 * @returns Provider configuration or undefined
 */
export function getProviderConfig(
  config: OAuthConfig,
  provider: string
): OAuthProviderConfig | undefined {
  return config.providers.get(provider)
}

/**
 * Checks if a provider is supported
 *
 * @param provider - Provider name to check
 * @returns True if the provider is supported
 */
export function isSupportedProvider(provider: string): provider is SupportedProvider {
  return SUPPORTED_PROVIDERS.includes(provider as SupportedProvider)
}

/**
 * Builds a WorkOS authorization URL
 *
 * @param config - OAuth configuration
 * @param params - Authorization parameters
 * @returns Constructed authorization URL
 */
export function buildWorkOSAuthorizationUrl(
  config: OAuthConfig,
  params: {
    provider: string
    redirectUri: string
    state: string
    scope?: string
    clientId?: string
  }
): string {
  const url = new URL(config.workos.authorizationEndpoint)

  url.searchParams.set('provider', params.provider)
  url.searchParams.set('redirect_uri', params.redirectUri)
  url.searchParams.set('state', params.state)

  if (params.scope) {
    url.searchParams.set('scope', params.scope)
  }

  if (params.clientId) {
    url.searchParams.set('client_id', params.clientId)
  } else if (config.workos.clientId) {
    url.searchParams.set('client_id', config.workos.clientId)
  }

  return url.toString()
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Validates a URL format
 *
 * @param url - URL string to validate
 * @returns True if the URL is valid
 */
export function isValidUrl(url: string): boolean {
  try {
    new URL(url)
    return true
  } catch {
    return false
  }
}
