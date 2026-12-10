# Ayuda de Jornix: preguntas frecuentes de uso

Complementa al README con lo que más preguntan los usuarios. Este archivo alimenta al
asistente de soporte (`npm run soporte:conocimiento`): escribilo para usuarios, no para
programadores.

## Ingreso y cuenta

- **Oficina (panel):** se entra en la página de ingreso con email y contraseña. La contraseña
  inicial la da quien creó el usuario (Usuarios, roles y alcance).
- **Campo (celular):** se entra con el código de la empresa, el celular y un PIN de 6 dígitos.
  El código de empresa lo ve la Dirección en Configuración y en la ficha de cada empleado.
  Si alguien olvidó el PIN, la Dirección (o quien gestione el personal) le asigna uno nuevo
  desde Personal → ficha del empleado → Acceso a la app de campo.
- Tras 12 horas sin usar la app de campo, la sesión se cierra sola en ese celular.
- Demasiados intentos fallidos bloquean el ingreso 15 minutos.
- **Mi cuenta** (panel: tocar tu nombre arriba a la derecha): doble factor y avisos.
  En la app de campo, lo mismo está en «Más».

## Autenticación de doble factor

- Agrega un código de 6 dígitos que genera una app del celular (Google Authenticator,
  Microsoft Authenticator, Authy, 1Password) además de la contraseña.
- Se activa en Mi cuenta → Activar doble factor: escanear el QR, escribir el código y confirmar.
- Desde entonces, cada ingreso pide el código. Cambia cada 30 segundos; si «no anda», casi
  siempre es la hora del celular: tiene que estar en automática.
- La Dirección puede exigirlo a todo el personal de oficina en Configuración → Seguridad y
  avisos. Antes de exigirlo tiene que activarlo en su propia cuenta. La app de campo sigue
  con el PIN.
- Si alguien perdió el celular: la Dirección (permiso de usuarios) entra a Usuarios, roles y
  alcance y toca «Quitar» junto a la etiqueta «doble factor» de esa persona.

## Avisos: campana, notificaciones push y WhatsApp

- Todo aviso aparece en la campana (panel) o en Avisos (campo): faltas, pedidos, licencias,
  recibos para firmar, reclamos, vencimientos, etc. Cada persona ve los que corresponden a
  su rol.
- **Notificaciones push:** en Mi cuenta (o Más → Notificaciones) tocar «Activar
  notificaciones» y aceptar el permiso del navegador. Hay que hacerlo en cada dispositivo.
  En iPhone primero hay que agregar Jornix a la pantalla de inicio (Compartir → Agregar a
  inicio) y abrirla desde ahí. Si el navegador las bloqueó, se habilitan desde el candado
  de la barra de direcciones.
- **WhatsApp:** la Dirección lo habilita para la empresa (Configuración → Seguridad y
  avisos). Después cada usuario marca «Recibir avisos por WhatsApp» y carga su número con
  código de área, sin 0 ni 15 (ej. 11 2345 6789).
- «Enviarme un aviso de prueba» (en Mi cuenta) manda un aviso a uno mismo por todos los
  canales activos. Hasta 3 por hora.
- En Configuración → Seguridad y avisos la Dirección ve cuántos avisos salieron en los
  últimos 7 días y el último error.

## Asistente de ayuda

- Responde cómo usar Jornix según la documentación. No ve ni cambia datos de la empresa:
  para revisar un caso puntual (un fichaje, un pedido) hay que mirarlo en su sección.
- Si no alcanza, escribí a soporte de Jornix o consultá con la Dirección de tu empresa.
