import { Clapperboard, Lightbulb, FileText, Mic, Scissors, Film, Music, Image, Box, Captions, LayoutTemplate, FolderOpen, type LucideIcon } from 'lucide-react';

export interface ToolDef { path: string; icon: LucideIcon; es: string; en: string; descEs: string; descEn: string }
export const TOOLS: ToolDef[] = [
  { path: '/create', icon: Clapperboard, es: 'Crear video con IA', en: 'Create AI video', descEs: 'De una idea a un video completo con voz, imágenes, música y subtítulos.', descEn: 'From an idea to a full video with voice, images, music and captions.' },
  { path: '/ideas', icon: Lightbulb, es: 'Generar ideas', en: 'Generate ideas', descEs: 'Ideas virales por categoría y tendencias del día.', descEn: 'Viral ideas by category and today’s trends.' },
  { path: '/script', icon: FileText, es: 'Crear guiones', en: 'Write scripts', descEs: 'Gancho, desarrollo, final y llamada a la acción.', descEn: 'Hook, body, ending and call to action.' },
  { path: '/voice', icon: Mic, es: 'Generar voces', en: 'Generate voices', descEs: 'Voces naturales en español latino, de España e inglés.', descEn: 'Natural voices in Latin American, Spain Spanish and English.' },
  { path: '/clips', icon: Scissors, es: 'Convertir en clips', en: 'Video to clips', descEs: 'Encuentra los mejores momentos y crea clips verticales.', descEn: 'Find the best moments and make vertical clips.' },
  { path: '/editor', icon: Film, es: 'Editor de video', en: 'Video editor', descEs: 'Línea de tiempo multipista, efectos, texto y transiciones.', descEn: 'Multitrack timeline, effects, text and transitions.' },
  { path: '/music', icon: Music, es: 'Música y efectos', en: 'Music & SFX', descEs: 'Música original y efectos de sonido libres de derechos.', descEn: 'Original music and royalty-free sound effects.' },
  { path: '/images', icon: Image, es: 'Generador de imágenes', en: 'Image generator', descEs: 'Imágenes con IA, fotos libres y quitar fondos.', descEn: 'AI images, free stock photos and background removal.' },
  { path: '/3d', icon: Box, es: 'Escáner 3D', en: '3D scanner', descEs: 'Modelos 3D desde fotos; GLB, GLTF y OBJ.', descEn: '3D models from photos; GLB, GLTF and OBJ.' },
  { path: '/subtitles', icon: Captions, es: 'Subtítulos automáticos', en: 'Auto subtitles', descEs: 'Transcribe, corrige, traduce y exporta SRT/VTT.', descEn: 'Transcribe, fix, translate and export SRT/VTT.' },
  { path: '/thumbnails', icon: LayoutTemplate, es: 'Crear miniaturas', en: 'Thumbnails', descEs: 'Portadas para YouTube, Facebook y Reels.', descEn: 'Covers for YouTube, Facebook and Reels.' },
  { path: '/projects', icon: FolderOpen, es: 'Mis proyectos', en: 'My projects', descEs: 'Tus videos y archivos, guardados automáticamente.', descEn: 'Your videos and files, saved automatically.' },
];
