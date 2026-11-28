import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Port the backend (Express, app/backend) listens on. See app/backend/README.md.
 */
export const API_PORT = 4000;

/**
 * Fixed backend URL baked into the build via `extra.apiBaseUrl` (see
 * app.config.js, which reads it from the `API_BASE_URL` env var — set per
 * build profile in eas.json). Only present in a build made with that env var
 * set, i.e. an EAS build (preview/production). A standalone build has no
 * Metro/dev-server to discover a LAN IP from at all, so this takes priority
 * over `resolveApiHost()` below whenever it's set.
 */
const configuredServerUrl = Constants.expoConfig?.extra?.apiBaseUrl as string | undefined;

/**
 * Resolves the host the phone/emulator running Expo Go (or a dev client)
 * should use to reach the developer's machine (where the backend runs) —
 * ONLY used when `configuredServerUrl` above is absent, i.e. in local dev.
 *
 * `Constants.expoConfig?.hostUri` is populated by the Expo dev server with
 * something like "192.168.1.5:8081" (verified against the SDK 57 type
 * definitions shipped in node_modules/expo-constants — "Only present during
 * development using @expo/cli"). We only need the host part; our own
 * `API_PORT` is used instead of whatever port Metro is on.
 */
function resolveApiHost(): string {
  if (Platform.OS === 'web') {
    return 'localhost';
  }

  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.split(':')[0];
  if (host) {
    return host;
  }

  console.warn(
    '[api/config] Não foi possível resolver o IP do servidor de desenvolvimento via ' +
      'Constants.expoConfig?.hostUri. Usando "localhost" como fallback — isso só ' +
      'funciona no emulador/simulador, não em um dispositivo físico na mesma rede.'
  );
  return 'localhost';
}

export const SERVER_BASE_URL = configuredServerUrl ?? `http://${resolveApiHost()}:${API_PORT}`;

export const API_BASE_URL = `${SERVER_BASE_URL}/api`;

/**
 * The backend stores recipe photos as relative paths ("/uploads/<id>.jpg")
 * because the host differs per device — this turns one into a loadable URL.
 */
export function resolveImageUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  return /^https?:\/\//.test(path) ? path : `${SERVER_BASE_URL}${path}`;
}
