// src/alertsDb.ts

export interface Alert {
  id: string;
  userId: string;
  channelId: string;
  tokenAddress: string;
  targetPrice: number;
  alertType: "COMPRA" | "VENDA";
  isActive: boolean;
}

const alertsMap = new Map<string, Alert>();

export function createAlert(alert: Omit<Alert, "id">): Alert {
  const id = Date.now().toString();
  const newAlert: Alert = { id, ...alert };
  alertsMap.set(id, newAlert);
  console.log(`Alerta criado: ${newAlert.id}`);
  return newAlert;
}

export function getAllActiveAlerts(): Alert[] {
  return Array.from(alertsMap.values()).filter((alert) => alert.isActive);
}

export function deactivateAlert(id: string) {
  const alert = alertsMap.get(id);
  if (alert) {
    alert.isActive = false;
    alertsMap.set(id, alert);
  }
}
