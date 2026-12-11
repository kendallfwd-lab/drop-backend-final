# Recuperación de contraseña por correo

El backend ya genera tokens aleatorios de un solo uso, los almacena únicamente como hash y los vence después de 15 minutos.

Para activar el envío real con Resend, configura en Railway o en el `.env` local:

```env
RESEND_API_KEY=re_xxxxxxxxx
EMAIL_FROM=Drop Zone CR <seguridad@tu-dominio-verificado.com>
EMAIL_REPLY_TO=soporte@tu-dominio-verificado.com
FRONTEND_URL=https://tu-frontend-publico.com
```

`EMAIL_FROM` debe pertenecer a un dominio verificado en Resend. Nunca publiques la API key ni la incluyas en el frontend. En desarrollo, si Resend no está configurado, el backend muestra el token localmente únicamente para pruebas; en producción no expone el token.
