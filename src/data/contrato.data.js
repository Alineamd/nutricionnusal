// ================================================================
// CONTRATO DE ENCARGO DE TRATAMIENTO (art. 28 RGPD) entre la consulta y ALINEA
// ----------------------------------------------------------------
// Texto propio que cubre el contenido del art. 28.3 RGPD y sigue la estructura de la guía de la
// AEPD (https://aepd.es/guias/guia-directrices-contratos.pdf). PENDIENTE de revisión por un
// asesor de protección de datos.
// Si cambia el texto, sube VERSION: los contratos ya firmados guardan su propia copia y no cambian.
// ================================================================
export const VERSION = '1.0';

// Datos de cada parte. "opcional" no impide firmar.
export const CAMPOS = {
  consulta: [
    { k: 'titular', l: 'Razón social' },
    { k: 'nif', l: 'NIF de la sociedad' },
    { k: 'domicilio', l: 'Domicilio social' },
    { k: 'email', l: 'Correo para avisos' },
    { k: 'representante', l: 'Quién firma (nombre y apellidos)' },
    { k: 'representanteNif', l: 'DNI o NIE de quien firma' },
    { k: 'cargo', l: 'Cargo de quien firma' },
    { k: 'dpd', l: 'Delegado de protección de datos', opcional: true },
  ],
  agencia: [
    { k: 'titular', l: 'Titular de ALINEA (razón social o nombre)' },
    { k: 'nif', l: 'NIF' },
    { k: 'domicilio', l: 'Domicilio' },
    { k: 'email', l: 'Correo para avisos' },
    { k: 'representante', l: 'Quién firma (nombre y apellidos)' },
    { k: 'representanteNif', l: 'DNI o NIE de quien firma' },
    { k: 'cargo', l: 'Cargo de quien firma' },
  ],
};

export const PENDIENTE = (l) => `[Pendiente: ${l}]`;

export function limpiar(parte, datos) {
  return Object.fromEntries(CAMPOS[parte].map(({ k }) => [k, String(datos?.[k] ?? '').replace(/\s+/g, ' ').trim()]));
}

export function faltan(datos) {
  return Object.entries(CAMPOS).flatMap(([parte, campos]) => campos
    .filter((c) => !c.opcional && !datos?.[parte]?.[c.k]).map((c) => ({ parte, campo: c.k, nombre: c.l })));
}

export function redactar(datos) {
  const v = (parte, k) => datos?.[parte]?.[k] || PENDIENTE(CAMPOS[parte].find((c) => c.k === k).l.toLowerCase());
  const quien = (parte) => `${v(parte, 'titular')}, con NIF ${v(parte, 'nif')} y domicilio en ${v(parte, 'domicilio')}, `
    + `representada por ${v(parte, 'representante')}, con DNI o NIE ${v(parte, 'representanteNif')}, en calidad de ${v(parte, 'cargo')}`;
  return {
    titulo: 'Contrato de encargo de tratamiento de datos personales',
    version: VERSION,
    secciones: [
      { t: 'Quién firma', p: [
        `Responsable del tratamiento («la Consulta»): ${quien('consulta')}. Correo para avisos: ${v('consulta', 'email')}.`
          + (datos?.consulta?.dpd ? ` Delegado de protección de datos: ${datos.consulta.dpd}.` : ''),
        `Encargada del tratamiento («ALINEA»): ${quien('agencia')}. Correo para avisos: ${v('agencia', 'email')}.`,
        'La Consulta presta su actividad en Almería (Andalucía). Las dos partes firman este contrato para cumplir el artículo 28 del Reglamento (UE) 2016/679 (RGPD) y la Ley Orgánica 3/2018 (LOPDGDD).',
      ] },
      { t: '1. Objeto', p: [
        'ALINEA desarrolla, mantiene y administra NUSAL, la aplicación con la que la Consulta atiende a sus pacientes. Para ello puede acceder a datos personales de los que la Consulta es responsable.',
        'Este contrato fija qué puede hacer ALINEA con esos datos. ALINEA no decide para qué se usan ni los utiliza para fines propios.',
      ] },
      { t: '2. Qué datos y para qué', p: [
        'Finalidad: alojar la aplicación y su base de datos, mantenerla, corregir errores, dar soporte, enviar los avisos de la aplicación y hacer copias de seguridad.',
        'Operaciones: recogida, registro, conservación, consulta, modificación, comunicación a los proveedores autorizados, copia y supresión, solo en lo necesario para esa finalidad.',
        'Personas afectadas: pacientes de la Consulta y personal que usa la aplicación.',
        'Datos identificativos y de uso: nombre, correo, teléfono, DNI, dirección, citas, estado de los pagos, mensajes, fecha y hora de acceso y dirección IP.',
        'Categorías especiales (datos de salud): historia clínica, peso y medidas, analíticas, medicación, alergias, dieta y seguimiento.',
      ] },
      { t: '3. Duración', p: [
        'El contrato empieza el día de la última firma y dura mientras ALINEA preste el servicio. El deber de confidencialidad y las obligaciones sobre los datos que ALINEA conserve continúan después.',
      ] },
      { t: '4. Obligaciones de ALINEA', p: [
        'a) Tratar los datos solo siguiendo las instrucciones documentadas de la Consulta, que son este contrato y las que se den por escrito, también para las transferencias fuera del Espacio Económico Europeo. Si una ley la obligara a otra cosa, lo avisará antes, salvo que esa ley lo prohíba.',
        'b) Avisar de inmediato a la Consulta si cree que una instrucción incumple la normativa de protección de datos.',
        'c) Garantizar que las personas autorizadas a tratar los datos se han comprometido por escrito a guardar confidencialidad y conocen las medidas de seguridad.',
        'd) Aplicar las medidas de seguridad del Anexo I, conforme al artículo 32 del RGPD.',
        'e) No ceder los datos a terceros, salvo a los proveedores autorizados del Anexo II o cuando la ley lo exija.',
        'f) Ayudar a la Consulta a responder a quienes ejerzan sus derechos. Si una solicitud llega a ALINEA, la enviará a la Consulta en un máximo de dos días laborables y no la contestará por su cuenta.',
        'g) Ayudar a la Consulta a cumplir los artículos 32 a 36 del RGPD: seguridad, brechas, evaluaciones de impacto y consultas previas.',
        'h) Llevar por escrito el registro de las actividades de tratamiento que realiza por cuenta de la Consulta, en los términos del artículo 30.2 del RGPD.',
        'i) Dar a la Consulta la información necesaria para demostrar que cumple este contrato y permitir auditorías, realizadas por la Consulta o por quien ella autorice, avisando con antelación razonable.',
      ] },
      { t: '5. Brechas de seguridad', p: [
        'ALINEA avisará a la Consulta por correo sin dilación indebida, y como máximo en 48 horas desde que tenga constancia de una brecha que afecte a los datos.',
        'El aviso dirá qué ha pasado, qué datos y cuántas personas pueden estar afectadas, las consecuencias probables y las medidas tomadas o propuestas. Si falta información, la enviará por partes.',
        'La Consulta decide si hay que notificar a la Agencia Española de Protección de Datos, que en su caso debe hacerse en 72 horas desde que la conoce, y a las personas afectadas.',
      ] },
      { t: '6. Proveedores (subencargados)', p: [
        'La Consulta autoriza a los proveedores del Anexo II para lo que allí se indica.',
        'Para añadir o cambiar un proveedor, ALINEA avisará por escrito con 15 días de antelación. La Consulta puede oponerse en ese plazo y, mientras tanto, el cambio no se aplicará.',
        'ALINEA exigirá a cada proveedor, por contrato, las mismas obligaciones de protección de datos que asume aquí y responderá ante la Consulta si el proveedor las incumple.',
        'Ningún proveedor de inteligencia artificial está autorizado a tratar datos de pacientes. Para activarlo hará falta una autorización previa y por escrito de la Consulta.',
      ] },
      { t: '7. Transferencias internacionales', p: [
        'La base de datos y las copias de seguridad se alojan en la Unión Europea (París). Algún proveedor del Anexo II puede tratar datos técnicos fuera del Espacio Económico Europeo. Solo se hará con las garantías del capítulo V del RGPD, como el Marco de Privacidad de Datos UE-EE. UU. o las cláusulas contractuales tipo de la Comisión Europea.',
      ] },
      { t: '8. Obligaciones de la Consulta', p: [
        'a) Tener una base legal para tratar los datos, informar a los pacientes y obtener su consentimiento explícito cuando sea necesario.',
        'b) Atender las solicitudes de derechos de los pacientes.',
        'c) Hacer, si corresponde, la evaluación de impacto y las consultas previas.',
        'd) Supervisar que el tratamiento cumple la normativa.',
        'e) Custodiar sus contraseñas, activar la verificación en dos pasos en las cuentas de su personal y avisar a ALINEA si sospecha de un acceso no autorizado.',
      ] },
      { t: '9. Al terminar el servicio', p: [
        'ALINEA entregará a la Consulta todos los datos en un formato electrónico de uso común y, cuando la Consulta confirme que los ha recibido, los borrará de sus sistemas y de los de sus proveedores en un máximo de 30 días.',
        'ALINEA solo podrá conservar, bloqueados, los datos que una ley le exija o que sean necesarios para atender posibles responsabilidades, y durante el plazo que esa ley marque.',
        'La Consulta es quien debe conservar la historia clínica durante el plazo legal.',
      ] },
      { t: '10. Responsabilidad y ley aplicable', p: [
        'Cada parte responde de sus propios incumplimientos en los términos del artículo 82 del RGPD. Si ALINEA usa los datos para fines distintos de los de este contrato, se la considerará responsable de ese tratamiento.',
        'Este contrato se rige por la normativa española y europea. Cualquier cambio se hará por escrito y con la firma de las dos partes.',
      ] },
      { t: '11. Firma electrónica', p: [
        'Las partes aceptan firmar este contrato dentro de la aplicación. Cada una entra con su cuenta, confirma su contraseña y firma. Con cada firma se guardan la fecha y la hora, la cuenta usada, la dirección IP, el navegador y la huella digital (SHA-256) del texto firmado.',
        'Quien firma declara que tiene poder suficiente para obligar a la parte que representa.',
      ] },
      { t: 'Anexo I. Medidas de seguridad', p: [
        '1. Conexión cifrada (HTTPS) entre la aplicación y el servidor.',
        '2. Cuentas personales con permisos según el papel de cada persona. Las contraseñas se guardan de forma irreversible y los intentos repetidos de acceso se bloquean.',
        '3. Verificación en dos pasos disponible para el personal. Cada parte la activará en sus cuentas antes de tratar datos de pacientes reales.',
        '4. Cifrado adicional en la base de datos de la historia clínica y de las notas clínicas.',
        '5. Base de datos cerrada al acceso público: solo el servidor de la aplicación llega a las tablas.',
        '6. Copia de seguridad diaria y cifrada. Se conservan las 30 más recientes.',
        '7. Registro de accesos y de cambios sobre datos sensibles.',
        '8. Revisión de estas medidas cuando cambie la aplicación o tras un incidente.',
      ] },
      { t: 'Anexo II. Proveedores autorizados', p: [
        'Supabase: servidor de la aplicación, base de datos y copias de seguridad, en la Unión Europea (París). Trata todos los datos del apartado 2. Sus registros técnicos pueden salir de esa región.',
        'Netlify, Inc. (Estados Unidos): publica los archivos de la aplicación. Trata datos técnicos de conexión, como la dirección IP. No recibe datos de salud.',
        'Piensa Solutions: buzón desde el que salen los correos de la aplicación. Trata el nombre, el correo y el contenido de los avisos, como la fecha de una cita, una duda del paciente o un mensaje de la Consulta. Puede incluir datos de salud si alguien los escribe ahí.',
        'Los avisos en el móvil, si la persona los activa, llegan cifrados a través del servicio de su navegador o de su teléfono (por ejemplo, Apple o Google).',
      ] },
    ],
  };
}

// Texto exacto sobre el que se calcula la huella (no depende del orden de las claves del JSON)
export function textoPlano(c) {
  return [`${c.titulo} (versión ${c.version})`, ...c.secciones.flatMap((s) => [s.t, ...s.p])].join('\n');
}
