# DMLogger – es

## 1.7.2

- Estilo navideño: Papá Noel ya no se corta en el borde del cuadro de edición. Cruza con fluidez todo su ancho, sea cual sea, y se desvanece antes del borde.
- Estilo navideño: nueva etiqueta para los mensajes borrados. La nieve descansa en el borde sin tapar el texto, un gorro de Papá Noel cuelga de la esquina y el balanceo es más suave.

## 1.7.1

- Discord Phoenix: listo para Sunbird 0.8.7 y las versiones más nuevas de Discord, que guardan los plugins de Sunbird en una carpeta nueva (Discord-PhoenixData\sunbird). El instalador la encuentra, instala DMLogger allí y trae tu registro y tus ajustes, también de las carpetas que Discord apartó.
- Al desinstalar, DMLogger también se quita de las carpetas apartadas, así que Sunbird no lo trae de vuelta.

## 1.7.0

- Nuevo estilo: 🎄 Navidad. Los cuadros de edición tienen nieve que cae, luces, un borde de bastón de caramelo y montones de nieve; la etiqueta de un mensaje borrado lleva un gorro de nieve y a Papá Noel. Con las animaciones «Locas» las luces corren, la etiqueta se balancea y el trineo cruza el cuadro. Se elige en los ajustes del plugin, en Tema; sin animaciones todo queda quieto.
- Discord Phoenix recibe los colores de este estilo.
- Si el sistema pide reducir el movimiento, ningún estilo se mueve.

## 1.6.3

- Vencord: el texto de las ediciones en el panel de DMLogger vuelve a leerse: el Discord más nuevo no pone color de texto en esa ventana y salía negro. El panel y el recuadro de edición usan ahora el color de texto de Discord (también con su nombre nuevo), con uno claro de reserva.

## 1.6.2

- Discord Phoenix: el cuadro de edición se parece más al de Vencord: una barra a la izquierda, el texto en su color normal y solo destacan las palabras cambiadas, en negrita dentro de un recuadro con fondo. (Phoenix colorea toda la línea de un color, así que una palabra sola no puede tener color propio.)
- Web: la vista previa del estilo está junto a las opciones y se queda a la vista al desplazarte; un clic la cambia al instante.

## 1.6.1

- Discord Phoenix: Phoenix no dibuja bloques de código de colores, así que el cuadro de edición ahora son líneas con los colores de tu tema (ANTES en el color de lo quitado, DESPUÉS en el de lo añadido, palabras cambiadas en recuadro). El registro abre con la lista de tus chats con avatares; un chat muestra sus mensajes borrados y editados con el filtro Todo / Borrados / Editados. Clic derecho en un servidor → DMLogger → Registrar este servidor, como en Vencord. Registro, ajustes y vista previa en 12 idiomas. Nombres de servidores en lugar de ID.

## 1.6.0

- Discord Phoenix: DMLogger ahora es un plugin wasm de Sunbird. El registro es una página real con avatares, insignias de colores BORRADO / EDITADO, las palabras quitadas en rojo y las añadidas en verde, los chats con sus fotos, filtros y búsqueda. Bajo un mensaje editado, el cuadro de Vencord: «Edición n · fecha», ANTES y DESPUÉS con los cambios marcados, en los colores de tu tema. Nuevo icono del botón, el de Vencord. Tu registro y ajustes se mantienen; Sunbird actualiza el plugin solo.

## 1.5.7

- Corrección para Sunbird 0.8.2: para el Phoenix de una instalación normal de Discord guarda sus plugins en una carpeta nueva (Discord\phoenix\sunbird) y deja atrás la antigua. El instalador ahora encuentra la carpeta que Sunbird usa de verdad, instala DMLogger allí y trae el registro y los ajustes de Phoenix desde la carpeta antigua.

## 1.5.6

- Corrección: el instalador ahora también cierra Discord Phoenix cuando Sunbird lo ejecuta como DiscordDevelopment.exe, así la actualización llega a Phoenix y Discord vuelve con los plugins de Sunbird.

## 1.5.5

- El instalador tiene «Actualizar todo»: muestra dónde está instalado DMLogger (Discord con Vencord, Discord Phoenix con Sunbird) y en qué versión, y lo actualiza en todos los sitios a la vez. Si el propio instalador es más antiguo, primero se actualiza y el nuevo sigue solo.

## 1.5.4

- Discord Phoenix: los mensajes borrados se quedan en el chat también después de reiniciar Discord, como en Vencord: DMLogger los vuelve a meter en el historial que carga Phoenix. También vuelven los mensajes borrados mientras usabas el Discord normal.
- El registro se parece más al panel de Vencord: filtros con contadores, tus chats como botones y entradas agrupadas por día con BORRADO / EDITADO y ANTES / DESPUÉS. Vuelve a ejecutar el instalador (elige Discord Phoenix): esta versión necesita un permiso más de Sunbird, que una actualización por Sunbird no añade sola.

## 1.5.3

- Discord Phoenix se ve como el plugin de Vencord: los mismos 6 temas (como colores de las líneas de DMLogger), mensajes borrados como etiqueta de color, texto de color, tachados o atenuados, ediciones como recuadro bajo el mensaje, cambios marcados en el texto, compacto o solo el texto anterior, y las etiquetas en 12 idiomas. El registro es una página con filtros (todo, borrados, editados) y /dmlog <texto> lo busca. Grupos y servidores siguen las mismas reglas que en Vencord. El instalador también trae tus ajustes de aspecto del Discord normal.

## 1.5.2

- Discord Phoenix: ahora también se registran por defecto tus propios mensajes, como en el Discord normal. El botón del registro está en el cuadro de mensaje, a la izquierda del botón de emoji, en vez de junto a Silenciar. Un registro vacío explica cómo traer el del Discord normal.

## 1.5.1

- Instalar para Discord Phoenix ahora pasa tu registro del Discord normal: los mensajes borrados y editados capturados allí aparecen en el registro de Phoenix, y los editados también muestran su texto anterior en Phoenix. Volver a ejecutar el instalador solo añade lo nuevo.

## 1.5.0

- 🔥 Discord Phoenix: DMLogger también funciona en la nueva app de Discord, con Sunbird. Los mensajes borrados se quedan en el chat con una línea roja «borrado», los editados muestran el texto anterior debajo y el botón junto a Silenciar abre el registro. MD y grupos por defecto.
- El instalador pregunta qué Discord: el normal (Vencord), Discord Phoenix (Sunbird) o ambos. Sunbird descarga las nuevas versiones solo.
- Nueva descarga: dmlogger-sunbird.zip – solo el plugin de Phoenix, para añadirlo a mano en Sunbird (Ajustes → Sunbird → Plugins → + File).

## 1.4.0

- 🎨 6 temas: Discord, Cyber (neón, glitch), Anime UwU (pastel, brillitos), Terminal, Vaporwave y Minimal – el panel también cambia.
- ✏ 4 formas de mostrar ediciones: cuadro bajo el mensaje, dentro del mensaje (cambios marcados), etiqueta compacta o solo el texto antiguo.
- 🗑 4 estilos para borrados: etiqueta roja, texto rojo, tachado o atenuado.
- ✨ Animaciones: desactivadas, suaves o locas (cada tema tiene las suyas). Todo en los ajustes del plugin, con vista previa en vivo.

## 1.3.3

- Arreglo: desde la 1.3.0 Discord podía congelarse al iniciar (se veía la ventana pero no se podía pulsar nada). Si te pasó, abre una vez el instalador y pulsa Reparar.

## 1.3.2

- La ventana de actualización muestra las novedades en el idioma de tu Discord.
- Actualizar dentro de Discord funciona sin git (la versión de Vencord se lee directamente de su carpeta).
