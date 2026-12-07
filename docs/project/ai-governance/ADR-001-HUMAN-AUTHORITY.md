# ADR-001 - La IA no es autoridad transaccional

## Decision

Gemini puede consultar datos autorizados, proponer contenido y preparar solicitudes. No puede confirmar pagos, entregas, descuentos, precios, publicaciones ni cambios sensibles por si solo. El backend determinista valida permisos, estado, version y datos comerciales; una persona autorizada confirma el efecto.

## Consecuencias

- Las herramientas de IA llaman servicios de aplicacion, nunca SQL arbitrario.
- Toda mutacion sensible genera auditoria.
- Una respuesta de IA fallida no bloquea la transaccion principal ni produce un estado ficticio.

