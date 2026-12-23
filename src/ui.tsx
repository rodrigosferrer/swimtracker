// Componentes visuales comunes a todas las secciones.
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
