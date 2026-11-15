import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding database...");

  // Create templates
  const templateDisfraces = await prisma.template.upsert({
    where: { id: "template-disfraces" },
    update: {},
    create: {
      id: "template-disfraces",
      name: "Disfraces General",
      titleTpl:
        "🎭 {title} - Talla {sizes} | Envío disponible",
      descTpl:
        "✨ {title} de excelente calidad!\n\n📏 Tallas disponibles: {sizes}\n💰 Precio: ${price} MXN\n\n{description}\n\n📦 Envío a todo México\n📲 Escríbeme para más información!",
      category: "Disfraces",
    },
  });

  const templateAccesorios = await prisma.template.upsert({
    where: { id: "template-accesorios" },
    update: {},
    create: {
      id: "template-accesorios",
      name: "Accesorios",
      titleTpl: "🎃 {title} | Precio: ${price} MXN",
      descTpl:
        "🌟 {title}\n\n{description}\n\n💰 Precio: ${price} MXN\n📦 Stock disponible: {stock} piezas\n\n📲 Contáctame para más info!",
      category: "Accesorios",
    },
  });

  console.log("Templates created:", templateDisfraces.name, templateAccesorios.name);

  // Create products
  const product1 = await prisma.product.upsert({
    where: { sku: "DIS-BRUJA-001" },
    update: {},
    create: {
      sku: "DIS-BRUJA-001",
      title: "Disfraz de Bruja Clásica",
      description:
        "Disfraz de bruja clásica con vestido negro largo, sombrero puntiagudo y capa. Material de alta calidad, cómodo y duradero. Perfecto para Halloween, fiestas temáticas y eventos.",
      price: 350,
      category: "Disfraces",
      status: "ACTIVE",
      stock: 15,
      variants: {
        create: [
          { size: "S", stock: 5 },
          { size: "M", stock: 5 },
          { size: "L", stock: 5 },
        ],
      },
    },
  });

  const product2 = await prisma.product.upsert({
    where: { sku: "DIS-SUPER-002" },
    update: {},
    create: {
      sku: "DIS-SUPER-002",
      title: "Disfraz de Superhéroe",
      description:
        "Disfraz de superhéroe con capa, máscara y traje completo. Diseño moderno y llamativo. Ideal para niños y adultos en fiestas, Halloween y eventos especiales.",
      price: 450,
      category: "Disfraces",
      status: "ACTIVE",
      stock: 20,
      variants: {
        create: [
          { size: "S", stock: 5 },
          { size: "M", stock: 5 },
          { size: "L", stock: 5 },
          { size: "XL", stock: 5 },
        ],
      },
    },
  });

  const product3 = await prisma.product.upsert({
    where: { sku: "ACC-HALLOWEEN-003" },
    update: {},
    create: {
      sku: "ACC-HALLOWEEN-003",
      title: "Accesorios Halloween Set",
      description:
        "Set completo de accesorios para Halloween: araña decorativa, telarañas, calabaza plástica, murciélagos y más. Ideal para decorar tu disfraz o tu hogar.",
      price: 150,
      category: "Accesorios",
      status: "ACTIVE",
      stock: 20,
    },
  });

  console.log("Products created:", product1.title, product2.title, product3.title);
  console.log("Seeding complete!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
