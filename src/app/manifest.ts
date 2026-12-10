import type { MetadataRoute } from 'next';

/** The PWA manifest: needed for "הוסף למסך הבית", which iOS requires before Web Push works. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'הסמסטר שלי',
    short_name: 'הסמסטר שלי',
    description: 'מרכז הניהול האישי של הסטודנט לסמסטר',
    lang: 'he',
    dir: 'rtl',
    start_url: '/',
    display: 'standalone',
    background_color: '#eef6f7',
    theme_color: '#0f5f63',
    icons: [
      { src: '/favicon.ico', sizes: '48x48', type: 'image/x-icon' },
      { src: '/icon.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
