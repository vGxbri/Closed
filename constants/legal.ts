/**
 * Textos legales
 * Términos de uso y política de privacidad de Closed, y datos de contacto de soporte.
 * BORRADOR: revisar antes de publicar y completar los datos entre corchetes.
 * La web pública (docs/) se genera desde aquí: tras cambiarlos, ejecutar
 * `node scripts/build-legal-site.mjs`.
 */

/** Correo al que llegan las consultas de soporte y los avisos de contenido. */
export const SUPPORT_EMAIL = "soporte.closed@gmail.com";

/** Persona responsable de la app y del tratamiento de datos. */
export const LEGAL_OWNER = "Gabriel Francisque Almarcha Martínez";

export const LEGAL_UPDATED_AT = "7 de diciembre de 2026";

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export interface LegalDocument {
  main: string;
  accent: string;
  sections: LegalSection[];
}

export type LegalDocumentId = "terminos" | "privacidad";

const TERMS: LegalDocument = {
  main: "Términos",
  accent: "de uso",
  sections: [
    {
      title: "Qué es Closed",
      paragraphs: [
        `Closed es una app para grupos privados de amigos, ofrecida por ${LEGAL_OWNER}. Al crear una cuenta o seguir usando la app aceptas estos términos. Si no estás de acuerdo, no uses Closed.`,
        "Necesitas tener al menos 16 años para usar la app.",
      ],
    },
    {
      title: "Tu cuenta",
      paragraphs: [
        "Eres responsable de lo que se haga con tu cuenta y de mantener segura tu contraseña. Puedes eliminar tu cuenta cuando quieras desde el menú de Tus grupos.",
      ],
    },
    {
      title: "Lo que publicas",
      paragraphs: [
        "Tú eres el dueño de los mensajes, fotos, vídeos y demás contenido que compartes. Nos das permiso para guardarlo y mostrarlo a los miembros de los grupos donde lo publicas, solo para que la app funcione.",
        "Solo debes compartir contenido que tengas derecho a compartir y que no vulnere los derechos de otras personas, como su imagen o su intimidad.",
      ],
    },
    {
      title: "Tolerancia cero con el contenido ofensivo",
      paragraphs: [
        "En Closed no se permite el contenido ni el comportamiento abusivo. Está prohibido publicar contenido sexual explícito, violento, que incite al odio o a la discriminación, que acose, amenace o intimide a otras personas, que sea ilegal o que muestre a alguien sin su consentimiento. Tampoco se permite el spam ni suplantar a otras personas.",
        "Puedes reportar cualquier mensaje, foto o usuario y bloquear a quien quieras. Revisamos los reportes en un plazo máximo de 24 horas. Si un contenido incumple estas normas lo eliminamos, y podemos suspender o eliminar la cuenta de quien lo publicó.",
      ],
    },
    {
      title: "Grupos",
      paragraphs: [
        "Los propietarios y administradores de cada grupo pueden gestionar sus miembros, sus permisos y su contenido. Closed no se hace responsable de cómo se organiza cada grupo, pero actuará ante cualquier contenido que incumpla estos términos.",
      ],
    },
    {
      title: "El servicio",
      paragraphs: [
        "Closed se ofrece tal cual, sin garantías de que funcione siempre sin interrupciones ni errores. Podemos cambiar o dejar de ofrecer funciones, y modificar estos términos; si el cambio es importante, te avisaremos en la app.",
        "En la medida en que lo permita la ley, no respondemos de los daños indirectos derivados del uso de la app ni del contenido que publiquen otros usuarios.",
      ],
    },
    {
      title: "Ley aplicable y contacto",
      paragraphs: [
        "Estos términos se rigen por la ley española, sin perjuicio de los derechos que te reconozca la ley de tu país de residencia.",
        `Para cualquier duda o para avisar de un contenido, escribe a ${SUPPORT_EMAIL}.`,
      ],
    },
  ],
};

const PRIVACY: LegalDocument = {
  main: "Política",
  accent: "de privacidad",
  sections: [
    {
      title: "Responsable",
      paragraphs: [
        `El responsable del tratamiento de tus datos es ${LEGAL_OWNER}. Puedes contactar en ${SUPPORT_EMAIL}.`,
      ],
    },
    {
      title: "Qué datos tratamos",
      paragraphs: [
        "Datos de cuenta: tu correo, tu nombre y tu foto de perfil. Si entras con Google, recibimos de Google tu nombre, tu correo y tu foto. Si entras con Apple, recibimos de Apple tu nombre y tu correo, que puede ser una dirección privada de reenvío si así lo eliges.",
        "Contenido que compartes en tus grupos: mensajes, fotos y vídeos, eventos, gastos, notas, listas, votaciones y el nombre y la foto que uses en cada grupo.",
        "Reportes y bloqueos que hagas, para poder revisarlos y aplicarlos.",
        "No usamos publicidad, no hacemos seguimiento entre apps y no vendemos tus datos.",
      ],
    },
    {
      title: "Para qué y con qué base",
      paragraphs: [
        "Usamos tus datos para darte el servicio: crear tu cuenta, mostrar tu contenido a los miembros de tus grupos y mantener la app segura, lo que incluye revisar los reportes. La base legal es el contrato que aceptas con los términos de uso y nuestro interés legítimo en evitar abusos.",
      ],
    },
    {
      title: "Quién puede verlos",
      paragraphs: [
        "Lo que publicas en un grupo solo lo ven los miembros de ese grupo. Tu nombre y tu foto de perfil pueden verlos los usuarios que compartan grupo contigo.",
        "Los datos se guardan en Supabase, nuestro proveedor de base de datos y almacenamiento, en servidores de la Unión Europea (Irlanda). El inicio de sesión con Google o con Apple lo gestionan Google y Apple.",
      ],
    },
    {
      title: "Cuánto tiempo los guardamos",
      paragraphs: [
        "Mientras tengas la cuenta. Si eliminas tu cuenta desde la app, borramos tu perfil y el contenido que hayas creado o subido. Los grupos de los que eras propietario pasan a otro miembro, o se borran si no queda nadie.",
        "Los reportes pueden conservarse un tiempo limitado después para atender posibles reclamaciones.",
      ],
    },
    {
      title: "Tus derechos",
      paragraphs: [
        `Puedes acceder a tus datos, corregirlos, borrarlos, oponerte a su uso, limitarlo o pedir una copia escribiendo a ${SUPPORT_EMAIL}. Si crees que no los tratamos bien, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).`,
      ],
    },
    {
      title: "Menores",
      paragraphs: [
        "Closed no está dirigida a menores de 16 años. Si sabemos que una cuenta pertenece a un menor de esa edad, la eliminaremos.",
      ],
    },
  ],
};

export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  terminos: TERMS,
  privacidad: PRIVACY,
};
