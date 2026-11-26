#!/usr/bin/env node
/**
 * Crea un usuario con rol CATALOG_MANAGER.
 * Genera una contraseña aleatoria de 4 palabras y la muestra UNA SOLA VEZ.
 *
 * Uso:    node scripts/create-catalog-manager.mjs [email] [nombre]
 * Ejemplo: node scripts/create-catalog-manager.mjs mari@example.com Mari
 */

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// Lista de 100 palabras comunes en español, fáciles de escribir en móvil.
// Solo minúsculas, sin acentos, sin caracteres especiales.
const PALABRAS = [
  "luna", "pera", "casa", "mesa", "silla", "agua", "nube", "rosa",
  "campo", "rio", "pan", "luz", "vela", "llave", "cama", "mapa",
  "libro", "copa", "flor", "lago", "monte", "plato", "taza", "pato",
  "gato", "perro", "limon", "mango", "coco", "fruta", "verde", "azul",
  "blanco", "rojo", "boca", "brazo", "mano", "dedo", "pie", "cara",
  "ojo", "nariz", "pelo", "tierra", "fuego", "viento", "mar", "sol",
  "noche", "dia", "tarde", "manana", "semana", "mes", "ano", "hora",
  "minuto", "tiempo", "camino", "puerta", "ventana", "techo", "piso",
  "jardin", "cocina", "sala", "cuarto", "bano", "patio", "calle",
  "plaza", "parque", "tienda", "banco", "escuela", "iglesia", "hotel",
  "tren", "carro", "bici", "barco", "avion", "vuelo", "viaje", "mapa",
  "ciudad", "pueblo", "pais", "mundo", "persona", "amigo", "familia",
  "nino", "adulto", "mujer", "hombre", "madre", "padre", "hijo",
];

function generarContrasena() {
  const seleccion = [];
  while (seleccion.length < 4) {
    const palabra = PALABRAS[Math.floor(Math.random() * PALABRAS.length)];
    if (!seleccion.includes(palabra)) seleccion.push(palabra);
  }
  return seleccion.join("");
}

async function main() {
  const email  = process.argv[2];
  const nombre = process.argv[3] ?? "Gestora de Catálogo";

  if (!email) {
    console.error("Uso: node scripts/create-catalog-manager.mjs <email> [nombre]");
    process.exit(1);
  }

  const contrasena = generarContrasena();
  const hash = await bcrypt.hash(contrasena, 12);

  const db = new PrismaClient();
  try {
    const user = await db.user.create({
      data: {
        email,
        name: nombre,
        passwordHash: hash,
        role: "CATALOG_MANAGER",
      },
    });

    console.log("\n Usuario creado exitosamente");
    console.log("─────────────────────────────────");
    console.log("  Nombre: ", nombre);
    console.log("  Email: ", email);
    console.log("  Rol:    CATALOG_MANAGER");
    console.log("  ID:    ", user.id);
    console.log("\n  Contraseña (guárdala ahora — no se puede recuperar):");
    console.log(" ", contrasena);
    console.log("─────────────────────────────────\n");
  } catch (error) {
    if (error.code === "P2002") {
      console.error("Error: Ya existe un usuario con ese email.");
    } else {
      console.error("Error:", error.message);
    }
    process.exit(1);
  } finally {
    await db.$disconnect();
  }
}

main();
