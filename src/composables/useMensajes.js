import { reactive } from 'vue'
import { DURACION_EXITO, DURACION_INLINE } from '../utils/alertTimes.js'

export function useMensajes() {
    const mensaje = reactive({ tipo: null, texto: '' })
    const mensajeInline = reactive({ tipo: null, texto: '' })
    let timerMensaje = null
    let timerMensajeInline = null

    function mostrarMensaje(tipo, texto, duracion = DURACION_EXITO) {
        if (timerMensaje) {
            clearTimeout(timerMensaje)
            timerMensaje = null
        }
        mensaje.tipo = tipo
        mensaje.texto = texto
        if (duracion > 0) {
            timerMensaje = setTimeout(() => {
                mensaje.tipo = null
                mensaje.texto = ''
                timerMensaje = null
            }, duracion)
        }
    }

    function mostrarMensajeInline(tipo, texto, duracion = DURACION_INLINE) {
        if (timerMensajeInline) {
            clearTimeout(timerMensajeInline)
            timerMensajeInline = null
        }
        mensajeInline.tipo = tipo
        mensajeInline.texto = texto
        if (duracion > 0) {
            timerMensajeInline = setTimeout(() => {
                mensajeInline.tipo = null
                mensajeInline.texto = ''
                timerMensajeInline = null
            }, duracion)
        }
    }

    return { mensaje, mostrarMensaje, mensajeInline, mostrarMensajeInline }
}
