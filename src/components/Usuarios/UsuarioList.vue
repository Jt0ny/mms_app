<template>
    <div class="data-card stretch-height">
        <div class="data-card-header">
            <div class="flex-align-center gap-14">
                <span class="form-icon flex-align-center">
                    <UsersIcon class="icon-lg text-white" />
                </span>
                <div>
                    <h2>Usuarios actuales</h2>
                    <p class="data-card-subtitle">Usuarios registrados en el sistema</p>
                </div>
            </div>
            <button type="button" class="btn-header-outline" :disabled="cargando" @click="$emit('actualizar')">
                <ArrowPathIcon class="icon-sm" :class="{ 'spin': cargando }" />
                {{ cargando ? 'Cargando...' : 'Actualizar' }}
            </button>
        </div>

        <div v-if="cargando" class="table-loading-state">
            <p>Cargando usuarios...</p>
        </div>

        <div v-else-if="usuarios.length > 0" class="data-card-content">
            <div class="data-card-info">
                <p><strong>{{ usuarios.length }}</strong> usuarios registrados</p>
            </div>

            <table class="data-card-table">
                <thead>
                    <tr>
                        <th>Nombre</th>
                        <th>Rol</th>
                        <th class="actions-col">Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="usuario in usuarios" :key="usuario.id">
                        <td class="font-bold">{{ usuario.nombre }}</td>
                        <td>
                            <span class="badge" :class="usuario.rol === 'supervisor' ? 'badge-success' : 'badge-info'">
                                {{ formatearRol(usuario.rol) }}
                            </span>
                        </td>
                        <td class="actions-col">
                            <button type="button" class="btn-action-ghost edit" title="Cambiar contraseña"
                                @click="$emit('cambiar-contrasena', usuario)">
                                <KeyIcon class="icon-action text-info" />
                            </button>
                            <button type="button" class="btn-action-ghost delete" title="Eliminar usuario"
                                @click="$emit('eliminar', usuario.id)">
                                <TrashIcon class="icon-action text-error" />
                            </button>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <div v-else class="table-empty-state">
            <p>No hay usuarios registrados</p>
        </div>
    </div>
</template>
<script>
import { TrashIcon, ArrowPathIcon, UsersIcon, KeyIcon } from '@heroicons/vue/24/outline'

export default {
    name: 'UsuarioList',
    components: { TrashIcon, ArrowPathIcon, UsersIcon, KeyIcon },
    props: {
        usuarios: {
            type: Array,
            default: () => []
        },
        cargando: {
            type: Boolean,
            default: false
        }
    },
    emits: ['actualizar', 'eliminar', 'cambiar-contrasena'],
    methods: {
        formatearRol(rol) {
            if (!rol) return '-'
            return String(rol).charAt(0).toUpperCase() + String(rol).slice(1)
        }
    }
}
</script>
