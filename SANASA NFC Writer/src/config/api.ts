import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import Constants from "expo-constants";

export const LIVE_RENDER_API = "https://sanasa-insurance-api.onrender.com";
export const DEFAULT_DEV_IP = "192.168.42.36"; // LAN IP of current machine
export const PORT = "5000";

// Key for stored custom backend URL
const SERVER_URL_STORAGE_KEY = "sanasa_nfc_writer_server_url";

let cachedServerUrl: string | null = null;

export const getDefaultServerUrl = (): string => {
  // 1. Standalone production APK (installed on device outside Expo Go)
  const isExpoGo = Constants.appOwnership === "expo";
  if (!isExpoGo || !__DEV__) {
    return LIVE_RENDER_API;
  }

  // 2. If hostUri is available from Expo Metro (dev in Expo Go)
  const hostUri = Constants.expoConfig?.hostUri || (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;
  if (hostUri) {
    const ip = hostUri.split(":")[0];
    return `http://${ip}:${PORT}`;
  }

  // 3. Android emulator loopback to host (dev only)
  if (Platform.OS === "android" && !Constants.isDevice) {
    return `http://10.0.2.2:${PORT}`;
  }

  // 4. Physical Android device dev fallback
  return `http://${DEFAULT_DEV_IP}:${PORT}`;
};

export const getServerUrl = async (): Promise<string> => {
  if (cachedServerUrl) return cachedServerUrl;
  try {
    const saved = await AsyncStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      const cleaned = saved.trim().replace(/\/+$/, "");
      // Prevent stale emulator/localhost HTTP URLs from breaking production APK builds
      const isStaleLocalInProd =
        !__DEV__ &&
        (cleaned.includes("10.0.2.2") || cleaned.includes("localhost") || cleaned.includes("127.0.0.1"));
      if (!isStaleLocalInProd) {
        cachedServerUrl = cleaned;
        return cachedServerUrl;
      }
    }
  } catch {
    // fallback
  }

  cachedServerUrl = getDefaultServerUrl();
  return cachedServerUrl;
};

export const setCustomServerUrl = async (url: string): Promise<void> => {
  const clean = url.trim().replace(/\/+$/, "");
  cachedServerUrl = clean;
  await AsyncStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
};

export const resetServerUrl = async (): Promise<string> => {
  await AsyncStorage.removeItem(SERVER_URL_STORAGE_KEY);
  cachedServerUrl = getDefaultServerUrl();
  return cachedServerUrl;
};
