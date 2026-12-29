/**
 * Instala el agente como servicio de Windows usando node-windows.
 */
// @ts-ignore — node-windows no tiene tipos
import { Service } from "node-windows";
import { resolve } from "path";

const svc = new Service({
  name: "ML Labels Print Agent",
  description: "Agente de impresión de etiquetas Mercado Libre — Disfraces Mary",
  script: resolve(__dirname, "../dist/index.js"),
  nodeOptions: [],
});

svc.on("install", () => {
  console.log("Servicio instalado. Iniciando...");
  svc.start();
});

svc.on("alreadyinstalled", () => {
  console.log("El servicio ya está instalado.");
});

svc.on("start", () => {
  console.log("Servicio iniciado correctamente.");
});

svc.on("error", (err: Error) => {
  console.error("Error:", err.message);
});

const action = process.argv[2] || "install";

if (action === "install") {
  console.log("Instalando servicio ML Labels Print Agent...");
  svc.install();
} else if (action === "uninstall") {
  console.log("Desinstalando servicio...");
  svc.uninstall();
} else {
  console.log("Uso: ts-node install-service.ts [install|uninstall]");
}
