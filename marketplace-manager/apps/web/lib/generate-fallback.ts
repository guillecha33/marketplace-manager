export interface GenerateFallbackInput {
  title: string;
  category: string;
  price: number;
  description: string;
  sizes: string;
}

export interface GeneratedListing {
  title: string;
  description: string;
  variation1: { title: string; description: string };
  variation2: { title: string; description: string };
}

export function generateFallback(data: GenerateFallbackInput): GeneratedListing {
  const { title, price, sizes } = data;
  const sizesText = sizes ? `Tallas: ${sizes}` : "";

  return {
    title: `🎭 ${title} - ${sizesText} | Envío disponible`.slice(0, 100),
    description: `✨ ${title} de excelente calidad!\n\n📏 ${sizesText}\n💰 Precio: $${price} MXN\n\n${data.description}\n\n📦 Envío a todo México\n📲 ¡Escríbeme para más información!`.slice(0, 400),
    variation1: {
      title: `🌟 ${title} Disponible - $${price} MXN ${sizesText}`.slice(0, 100),
      description: `🎉 ¡${title} a un precio increíble!\n\n💰 Solo $${price} MXN\n📏 ${sizesText}\n\n${data.description}\n\n🚀 Envío rápido a todo México!`.slice(0, 400),
    },
    variation2: {
      title: `${title} | Precio: $${price} MXN | ${sizesText}`.slice(0, 100),
      description: `${title}\n\n${data.description}\n\n✅ ${sizesText}\n✅ Precio: $${price} MXN\n✅ Envío disponible\n\n📲 Contáctame!`.slice(0, 400),
    },
  };
}
