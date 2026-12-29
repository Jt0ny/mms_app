import { reactive, computed } from 'vue'
import UsuarioClient from '../client/UsuarioClient'
import { useCatalogos } from './useCatalogos'

const state = reactive({
  rol: null,
  usuarioId: null,
  usuarioNombre: null,
  inicializado: false
})

export function useAuth() {
  const isLogged = computed(() => !!state.rol)

  async function inicializar() {
    if (state.inicializado) return

    const response = await UsuarioClient.obtenerSesion()
    if (response && response.success && response.data) {
      const usuario = response.data
      state.rol = (usuario.rol || '').toLowerCase()
      state.usuarioId = usuario.id
      state.usuarioNombre = usuario.nombre
    }
    state.inicializado = true
  }

  function setUsuario(usuario) {
    const rol = (usuario.rol || '').toLowerCase()
    state.rol = rol
    state.usuarioId = usuario.id ?? ''
    state.usuarioNombre = usuario.nombre ?? ''
  }

  async function logout() {
    await UsuarioClient.logout()

    state.rol = null
    state.usuarioId = null
    state.usuarioNombre = null

    const { invalidar } = useCatalogos()
    invalidar()
  }

  return {
    rol: computed(() => state.rol),
    usuarioId: computed(() => state.usuarioId),
    usuarioNombre: computed(() => state.usuarioNombre),
    isLogged,
    inicializado: computed(() => state.inicializado),
    inicializar,
    login: setUsuario,
    logout
  }
}

export function obtenerRol() {
  return state.rol
}

export function estaAutenticado() {
  return !!state.rol
}

export function estaInicializado() {
  return state.inicializado
}
