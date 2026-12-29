<template>
  <div class="page-container clientes-page viewport-fit" :class="{ 'with-inline-form': mostrarFormulario }">
    <div class="page-content-wrap wide">
      <div class="page-header">
        <div>
          <h1 class="page-title">Directorio de Clientes</h1>
          <p class="page-subtitle">Administra y organiza tus brokers de facturación y destinos de entrega.</p>
        </div>
      </div>

      <Alertas :mensaje="mensaje" />
      <div class="page-grid clientes-grid" :class="{ 'with-form': mostrarFormulario }">
        <ClienteList :clientes="clientes" :cargando="cargando" titulo="1. Clientes de Facturación "
          mostrarSoloTipo="Facturación" :mostrarDetallesContacto="false"
          :clienteSeleccionadoId="clienteFacturacionSeleccionado?.id" @seleccionar="seleccionarFacturacion"
          @editar="seleccionarCliente" @eliminar="confirmarEliminar" />

        <ClienteList :clientes="clientes" :cargando="cargando" :titulo="clienteFacturacionSeleccionado
          ? `2. Destinos de Envío asociados (${clienteFacturacionSeleccionado.nombre})`
          : '2. Todos los Destinos de Envío'" mostrarSoloTipo="Envío"
          :clienteFacturacionFiltro="clienteFacturacionSeleccionado?.nombre" :mostrarDetallesContacto="true"
          @editar="seleccionarCliente" @eliminar="confirmarEliminar" />

        <ClienteForm v-if="mostrarFormulario" class="column-form" :clienteSeleccionado="clienteParaEditar"
          :clientesFacturacionDisponibles="nombresFacturacionDisponibles" :guardando="guardando"
          @guardar="guardarCliente" @cancelar="cerrarFormulario" />
      </div>
    </div>
  </div>
</template>

<script>
import ClienteClient from '../client/ClienteClient'
import ClienteList from '../components/clientes/ClienteList.vue'
import ClienteForm from '../components/clientes/ClienteForm.vue'
import Alertas from '../components/shared/Alertas.vue'
import { useMensajes } from '../composables/useMensajes.js'
import { useCatalogos } from '../composables/useCatalogos.js'

export default {
  name: 'ClientesPage',
  components: {
    ClienteList,
    ClienteForm,
    Alertas
  },
  setup() {
    const { mensaje, mostrarMensaje } = useMensajes()
    const catalogos = useCatalogos()
    return { mensaje, mostrarMensaje, catalogos }
  },

  data() {
    return {
      clientes: [],
      cargando: false,
      guardando: false,
      mostrarFormulario: false,
      clienteParaEditar: null,
      clienteFacturacionSeleccionado: null
    }
  },
  computed: {
    nombresFacturacionDisponibles() {
      return this.clientes.filter(c => c.tipo === 'Facturación' || c.tipo === 'Ambos').map(c => c.nombre)
        .sort((a, b) => a.localeCompare(b))
    }
  },
  mounted() {
    this.cargarClientes(true)
  },
  methods: {
    async cargarClientes(forceRefresh = false) {
      this.cargando = true
      const response = await this.catalogos.obtenerClientes(forceRefresh)

      if (response?.success === false) {
        this.clientes = []
        this.mostrarMensaje('error', 'Error al cargar los clientes')
      } else {
        this.clientes = response?.data ?? []
      }

      // Mantener la fila seleccionada sincronizada si cambió de nombre
      if (this.clienteFacturacionSeleccionado) {
        const matching = this.clientes.find(c => c.id === this.clienteFacturacionSeleccionado.id)
        if (matching) {
          this.clienteFacturacionSeleccionado = matching
        } else {
          this.clienteFacturacionSeleccionado = null
        }
      }
      this.cargando = false
    },
    seleccionarFacturacion(cliente) {
      if (this.clienteFacturacionSeleccionado && this.clienteFacturacionSeleccionado.id === cliente.id) {
        this.clienteFacturacionSeleccionado = null
      } else {
        this.clienteFacturacionSeleccionado = cliente
      }
    },
    seleccionarCliente(cliente) {
      this.clienteParaEditar = { ...cliente }
      this.mostrarFormulario = true
    },
    cerrarFormulario() {
      this.mostrarFormulario = false
      this.clienteParaEditar = null
    },
    async guardarCliente(payload) {
      this.guardando = true

      let response;
      if (payload.id) {
        response = await ClienteClient.actualizarCliente(payload.id, payload)
      } else {
        response = await ClienteClient.agregarCliente(payload)
      }

      this.guardando = false

      if (response.success) {
        this.mostrarMensaje('exito', payload.id ? 'Cliente actualizado correctamente' : 'Cliente registrado correctamente')
        this.cerrarFormulario()
        await this.cargarClientes(true)
      } else {
        this.mostrarMensaje('error', 'Error al guardar el cliente')
      }
    },
    async confirmarEliminar(cliente) {

      const response = await ClienteClient.eliminarCliente(cliente.id)

      if (response.success) {
        this.mostrarMensaje('exito', `Cliente "${cliente.nombre}" eliminado correctamente`)
        if (this.clienteParaEditar && this.clienteParaEditar.id === cliente.id) {
          this.cerrarFormulario()
        }
        if (this.clienteFacturacionSeleccionado && this.clienteFacturacionSeleccionado.id === cliente.id) {
          this.clienteFacturacionSeleccionado = null
        }
        await this.cargarClientes(true)
      } else {
        this.mostrarMensaje('error', 'Error al eliminar el cliente')
      }

    }
  }
}
</script>

<style scoped>
@media (min-width: 1025px) {
  .clientes-grid {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  }

  .clientes-grid.with-form {
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 2.5fr) minmax(0, 2fr);
  }
}

@media (min-width: 1025px) and (max-width: 1200px) {
  .clientes-page.with-inline-form {
    height: auto;
  }

  .clientes-grid.with-form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: 500px auto;
  }

  .column-form {
    grid-column: 1 / -1;
  }
}

.column-form {
  animation: slideInRight 0.3s ease-out;
}

@keyframes slideInRight {
  from {
    transform: translateX(30px);
    opacity: 0;
  }

  to {
    transform: translateX(0);
    opacity: 1;
  }
}

@media (max-width: 768px) {
  .column-form {
    animation: none;
  }
}
</style>
