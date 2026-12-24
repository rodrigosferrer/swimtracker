// Componentes visuales comunes a todas las secciones.
import { useEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Boton({
  secundario,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { secundario?: boolean }) {
  return <button {...props} className={secundario ? 'boton secundario' : 'boton'} />
}

// Campo de formulario: etiqueta arriba, input abajo.
export function Campo({
  etiqueta,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { etiqueta: string }) {
  return (
    <label className="campo">
      {etiqueta}
      <input {...props} />
    </label>
  )
}

// Tabla simple. Cada fila es una lista de celdas en el orden de `columnas`.
export function Tabla({ columnas, filas }: { columnas: string[]; filas: ReactNode[][] }) {
  return (
    <div className="tabla">
      <table>
        <thead>
          <tr>
            {columnas.map((columna) => (
              <th key={columna}>{columna}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={i}>
              {fila.map((celda, j) => (
                <td key={j}>{celda}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function MensajeError({ children }: { children: ReactNode }) {
  return (
    <p className="error" role="alert">
      {children}
    </p>
  )
}

export function EstadoVacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="vacio">
      <strong>{titulo}</strong>
      {children && <p>{children}</p>}
    </div>
  )
}

// Nombre de quien usa la app en una lista con otras personas: "Pablo (yo)".
// `corto` es para los lugares donde ese texto no entra: "Yo".
export function nombrePropio(nombre: string, corto = false) {
  return corto ? 'Yo' : `${nombre} (yo)`
}

// Círculo con las dos primeras letras del nombre. `yo` marca a quien usa la app.
export function Avatar({ nombre, yo }: { nombre: string; yo?: boolean }) {
  return (
    <span className={yo ? 'avatar yo' : 'avatar'} aria-hidden="true">
      {nombre.trim().slice(0, 2).toUpperCase()}
    </span>
  )
}

export type Barra = {
  etiqueta: string
  // Null: sin barra, por ejemplo un día que todavía no llegó.
  valor: number | null
  // Valor de comparación, dibujado detrás y sin número.
  detras?: number
  // 'yo': quien usa la app. 'primero': primer puesto o mejor semana, con una estrella.
  tono?: 'yo' | 'otro' | 'primero'
  // Día o semana en curso: la etiqueta va en negrita.
  actual?: boolean
}

// Gráfico de barras. Cada barra lleva su número arriba. `descripcion` cuenta los datos a quien no lo ve.
export function GraficoDeBarras({ barras, descripcion }: { barras: Barra[]; descripcion: string }) {
  const maximo = Math.max(1, ...barras.map((barra) => Math.max(barra.valor ?? 0, barra.detras ?? 0)))
  const alto = (valor: number) => `${(valor / maximo) * 100}%`
  return (
    <div className="barras" role="img" aria-label={descripcion}>
      {barras.map((barra, i) => (
        <div key={i}>
          <div className="trazado">
            {!!barra.detras && <i className="detras" style={{ height: alto(barra.detras) }} />}
            {!!barra.valor && (
              <i className={barra.tono ?? 'yo'} style={{ height: alto(barra.valor) }}>
                <span>
                  {barra.tono === 'primero' && '★ '}
                  {barra.valor.toLocaleString('es-AR')}
                </span>
              </i>
            )}
          </div>
          {barra.actual ? <strong>{barra.etiqueta}</strong> : <span>{barra.etiqueta}</span>}
        </div>
      ))}
    </div>
  )
}

// Línea chica con los valores de las últimas semanas. Un punto marca el último valor.
export function Minilinea({ valores, descripcion }: { valores: number[]; descripcion: string }) {
  const maximo = Math.max(1, ...valores)
  const x = (i: number) => 4 + (i * 88) / Math.max(1, valores.length - 1)
  const y = (valor: number) => 24 - (valor / maximo) * 20
  return (
    <svg className="minilinea" viewBox="0 0 96 28" width="96" height="28" role="img" aria-label={descripcion}>
      <polyline points={valores.map((valor, i) => `${x(i)},${y(valor)}`).join(' ')} />
      {valores.length > 0 && <circle cx={x(valores.length - 1)} cy={y(valores[valores.length - 1])} r="3" />}
    </svg>
  )
}

// Botón "⋯" que abre una lista de acciones. Se cierra al elegir, con Escape o al tocar afuera.
export function MenuDeAcciones({
  etiqueta,
  acciones,
}: {
  etiqueta: string
  acciones: { nombre: string; peligro?: boolean; alElegir: () => void }[]
}) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    const alTocar = (evento: PointerEvent) => {
      if (!caja.current!.contains(evento.target as Node)) setAbierto(false)
    }
    const alTeclear = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('pointerdown', alTocar)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('pointerdown', alTocar)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [abierto])

  return (
    <div className="acciones" ref={caja}>
      <button
        type="button"
        className="boton secundario"
        aria-label={etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}
      >
        ⋯
      </button>
      {abierto && (
        <div role="menu">
          {acciones.map((accion) => (
            <button
              key={accion.nombre}
              type="button"
              role="menuitem"
              className={accion.peligro ? 'peligro' : undefined}
              onClick={() => {
                setAbierto(false)
                accion.alElegir()
              }}
            >
              {accion.nombre}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Diálogo modal. Quien lo usa lo muestra mientras hace falta. Escape lo cierra y llama a `alCerrar`.
export function Dialogo({
  titulo,
  alCerrar,
  children,
}: {
  titulo: string
  alCerrar: () => void
  children: ReactNode
}) {
  const dialogo = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
  }, [])

  return (
    <dialog ref={dialogo} className="dialogo" onClose={alCerrar}>
      <h2>{titulo}</h2>
      {children}
    </dialog>
  )
}
