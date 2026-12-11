// Configuración del espejo en el móvil. Todo esto es PÚBLICO a propósito:
// la clave «publishable» de Supabase solo permite lo que dejan las políticas RLS
// (leer el espejo; escribir solo el usuario operador con su contraseña).
window.CNP_CONFIG = {
  SUPABASE_URL: 'https://sqwqmnwjjfzzqeqnlaoi.supabase.co',
  SUPABASE_CLAVE: 'sb_publishable_8AgsJZcezTiA49hHyzBggg_t9njt012',
  // Dirección de la página del móvil (la del QR). Vacía = sin QR.
  URL_MOVIL: 'https://coordinador-coder.github.io/cnp-bingo/movil.html',
};
