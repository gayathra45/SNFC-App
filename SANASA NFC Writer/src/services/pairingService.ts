import { getServerUrl } from "../config/api";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { PairedSession, storePairing, clearStoredPairing, getStoredStaff } from "./storageService";

export interface PairResult {
  success: boolean;
  pairing?: PairedSession;
  error?: string;
}

export async function getDeviceIdentifier(): Promise<{ deviceId: string; deviceName: string }> {
  const modelName = Device.modelName || (Platform.OS === "android" ? "Android Phone" : "Device");
  const brand = Device.brand || "Mobile";
  const deviceName = `${brand} ${modelName}`.trim();
  const deviceId = `android-${(Device.osBuildId || Math.random().toString(36).substring(2, 9)).replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)}`;
  return { deviceId, deviceName };
}

export async function pairWithPortal(pairingCode: string): Promise<PairResult> {
  try {
    const staff = await getStoredStaff();
    if (!staff) {
      return { success: false, error: "Please log in first to pair your device." };
    }

    const { deviceId, deviceName } = await getDeviceIdentifier();
    const baseUrl = await getServerUrl();

    const res = await fetch(`${baseUrl}/api/nfc-card/writer/pairing/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pairingCode: pairingCode.trim().toUpperCase(),
        deviceId,
        deviceName,
        staffId: staff._id,
        branch: staff.branch
      })
    });

    const data = await res.json();

    if (!res.ok) {
      return { success: false, error: data.error || "Pairing failed." };
    }

    const session: PairedSession = {
      pairingId: data.pairing.pairingId,
      branch: data.pairing.branch,
      staffId: data.pairing.staffId,
      staffName: data.pairing.staffName,
      deviceId: data.pairing.deviceId,
      deviceName: data.pairing.deviceName,
      pairedAt: data.pairing.pairedAt || new Date().toISOString()
    };

    await storePairing(session);
    return { success: true, pairing: session };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to communicate with pairing gateway." };
  }
}

export interface ActivePairedDevice {
  pairingId: string;
  deviceId: string;
  deviceName: string;
  branch: string;
  staffId?: string;
  staffName?: string;
  pairedAt?: string;
  lastActiveAt?: string;
  status?: string;
}

export async function fetchActivePairedDevices(branch: string): Promise<{
  paired: boolean;
  currentDevicePaired: boolean;
  devices: ActivePairedDevice[];
}> {
  try {
    const { deviceId } = await getDeviceIdentifier();
    const baseUrl = await getServerUrl();
    const res = await fetch(
      `${baseUrl}/api/nfc-card/writer/pairing/status?branch=${encodeURIComponent(branch)}&deviceId=${encodeURIComponent(deviceId)}`
    );
    if (!res.ok) {
      return { paired: false, currentDevicePaired: false, devices: [] };
    }
    const raw = await res.text();
    const data = raw ? JSON.parse(raw) : {};
    const list: ActivePairedDevice[] = [];

    if (Array.isArray(data.pairings)) {
      for (const p of data.pairings) {
        list.push({
          pairingId: p.pairingId || p._id || "",
          deviceId: p.deviceId || "",
          deviceName: p.deviceName || "NFC Writer Phone",
          branch: p.branch || branch,
          staffId: p.staffId,
          staffName: p.staffName,
          pairedAt: p.pairedAt || p.createdAt,
          lastActiveAt: p.lastActiveAt || p.updatedAt,
          status: p.status || "Paired"
        });
      }
    } else if (data.pairing) {
      const p = data.pairing;
      list.push({
        pairingId: p.pairingId || p._id || "",
        deviceId: p.deviceId || "",
        deviceName: p.deviceName || "NFC Writer Phone",
        branch: p.branch || branch,
        staffId: p.staffId,
        staffName: p.staffName,
        pairedAt: p.pairedAt || p.createdAt,
        lastActiveAt: p.lastActiveAt || p.updatedAt,
        status: p.status || "Paired"
      });
    }

    const currentDevice = list.find((d) => d.deviceId === deviceId) || (data.paired && list.length === 1 ? list[0] : null);
    if (currentDevice) {
      await storePairing({
        pairingId: currentDevice.pairingId,
        branch: currentDevice.branch,
        staffId: currentDevice.staffId || "",
        staffName: currentDevice.staffName || "Branch Staff",
        deviceId: currentDevice.deviceId,
        deviceName: currentDevice.deviceName,
        pairedAt: currentDevice.pairedAt || new Date().toISOString()
      });
    }

    return {
      paired: Boolean(data.paired || list.length > 0),
      currentDevicePaired: Boolean(currentDevice),
      devices: list
    };
  } catch {
    return { paired: false, currentDevicePaired: false, devices: [] };
  }
}

export async function verifyPairingStatus(branch: string): Promise<boolean> {
  const res = await fetchActivePairedDevices(branch);
  return res.paired;
}

export async function unpairDevice(): Promise<void> {
  try {
    const staff = await getStoredStaff();
    const { deviceId } = await getDeviceIdentifier();
    const baseUrl = await getServerUrl();
    await fetch(`${baseUrl}/api/nfc-card/writer/pairing/unpair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId,
        branch: staff?.branch || "",
        staffId: staff?._id || ""
      })
    });
  } finally {
    await clearStoredPairing();
  }
}
