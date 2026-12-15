# Textos de las tiendas (español, inglés y portugués)

En el **App Store** se envían solos (descripción, palabras clave, texto promocional y novedades) cuando `store/app-store/enviar-a-revision.txt` dice `Textos: sí`; el nombre y el subtítulo no. Para **Google Play** hay que copiarlos en la Play Console. En cada tienda, primero llena el idioma principal (Español) y luego agrega los otros dos idiomas en la ficha:
- **App Store Connect:** en la ficha de la app, menú de idioma arriba a la derecha → **Inglés (EE. UU.)** y **Portugués (Brasil)**.
- **Play Console:** **Ficha de Play Store principal** → **Administrar traducciones** → **Agregar tus propias traducciones** → **Inglés (Estados Unidos)** y **Portugués (Brasil)**.

## Capturas

En el App Store cada idioma tiene 10 capturas (estilo oscuro), en este orden:
`01-foto-ia`, `02-inicio`, `03-guiado`, `04-entreno-guardado`, `05-progreso`, `06-nutricion`, `07-retos`, `08-entrenador`, `09-insignias`, `10-como-se-hace`.
En Google Play son las 8 primeras. Antes de subirlas, borra las capturas viejas de la ficha.

Se generan solas desde la app real con `npm run store-shots` (en la carpeta `app`); los titulares están en `app/e2e/store-shots.copy.ts`.

| Tienda | Tamaño | Carpeta |
|---|---|---|
| App Store (iPhone 6,9") | 1290×2796 | [`app-store/es`](app-store/es), [`app-store/en`](app-store/en), [`app-store/pt`](app-store/pt) |
| App Store (iPad 13") | 2064×2752 | [`app-store/ipad/es`](app-store/ipad/es), [`app-store/ipad/en`](app-store/ipad/en), [`app-store/ipad/pt`](app-store/ipad/pt) |
| Google Play (teléfono) | 1080×1920 | [`google-play/es`](google-play/es), [`google-play/en`](google-play/en), [`google-play/pt`](google-play/pt) |

El ícono (`google-play/icon-512.png`) y el gráfico de funciones (`google-play/feature-graphic.png`) sirven para los tres idiomas.

---

## Español

### App Store

**Nombre** (máx. 30): `Fitness Life: Gym y Nutrición`

**Subtítulo** (máx. 30): `Rutinas, nutrición y coach IA`

**Texto promocional** (máx. 170):
```
Premium gratis hasta el 15 de enero, sin tarjeta. Además: Reto de 21 días gratis, calorías con una foto de tu plato y más de 800 ejercicios con animaciones.
```

**Palabras clave** (máx. 100):
```
gym,rutinas,gimnasio,pesas,fuerza,calorias,proteina,entrenador,ia,casa,mujeres,dieta,ayuno,reto
```

**Descripción:** la de abajo, más este final (Apple lo exige para las suscripciones):
```
FITNESS LIFE PREMIUM
• Mensual: 4,99 USD al mes, con el primer mes gratis para nuevos suscriptores.
• Anual: 39,99 USD al año.
El pago se carga a tu cuenta de Apple al confirmar la compra (o al terminar la prueba gratis). La suscripción se renueva sola salvo que la canceles al menos 24 horas antes del final del periodo. Puedes gestionarla y cancelarla en los Ajustes de tu cuenta de Apple.

Términos de uso: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#terminos
Privacidad: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#privacidad
```

### Google Play

**Nombre** (máx. 30): `Fitness Life: Gym y Nutrición`

**Descripción breve** (máx. 80):
```
Rutinas de gym o casa, calorías por foto, reto de 21 días y coach IA. ¡Gratis!
```

**Descripción completa:** la de abajo, más este final:
```
FITNESS LIFE PREMIUM
Entrenar es gratis. Premium añade la IA (entrenador personal, plan de comidas, coach de nutrición y comidas calculadas desde una foto), el entreno manos libres, la lista de la compra con escáner de código de barras, el ayuno intermitente y el resumen semanal. Plan mensual con 7 días de prueba gratis, o plan anual. Cancela cuando quieras desde Google Play.
```

### Descripción (las dos tiendas)
```
Fitness Life arma tu plan de fuerza en un minuto, cuenta las calorías de tu plato con una foto y te acompaña en cada entreno, cada comida y cada récord. En el gimnasio, con mancuernas o en casa sin material.

NUEVO: EL RETO DE 21 DÍAS
• Únete gratis con un toque: entrena o muévete 15 de los 21 días.
• Compite con la comunidad en la clasificación del reto.
• Comparte tu reto y tu progreso con tarjetas listas para tus historias.
• Recordatorios para no perder tu racha.

TU PLAN, A TU MEDIDA
• Dinos tu objetivo, tu nivel, tus días y dónde entrenas, y tu plan está listo.
• Tu plan avanza cada semana con nuevas fases y ejercicios.
• Secciones para mujeres y para el embarazo y el posparto.
• ¿Molestias en rodillas, espalda, hombros o muñecas? Cambiamos los ejercicios que cargan esa zona.

ENTRENA GUIADO, ¡Y MANOS LIBRES!
• Entreno a pantalla completa: prepárate, haz tu serie y descansa con cuenta atrás.
• Manos libres (Premium): di «listo» o «siguiente» y la app avanza sin tocar el teléfono.
• Más de 800 ejercicios con fotos, animaciones, pasos claros y videos de entrenadores reales.
• La app te dice cuándo subir de peso.
• ¿Máquina ocupada? Cámbiala al instante por otra del mismo músculo.
• ¿Cómo te sientes hoy? Cansado o con energía, el entreno se adapta.
• Entrenos de viaje sin material, de 15 a 20 minutos.
• Un aviso la noche antes con el entreno de mañana.
• Modo descanso o lesión: pausa tu racha sin perderla.

MIRA Y COMPARTE TU PROGRESO
• Constancia, récords, 1RM estimado, volumen y peso corporal.
• Resumen semanal cada domingo con un consejo para mejorar (Premium).
• Racha de días, calendario de actividad y widget en tu pantalla de inicio.
• Insignias y Gym Wrapped listos para tus historias de Instagram, Facebook y TikTok.
• Pasos de cada día con historial de 30 días, caminatas y paseos en bici con GPS, sueño y datos de Salud.

NUTRICIÓN SIN COMPLICARTE
• Calorías, proteína, carbohidratos y grasa con objetivos según tu meta.
• Busca en la tabla de alimentos o añade los tuyos.
• Agua del día con recordatorios y tus recetas.
• Planes de comidas gratis.
• Premium: haz una foto de tu plato y la IA calcula calorías, proteína, carbohidratos y grasa en segundos, plan de comidas de 7 días, coach de nutrición con IA, escáner de código de barras, lista de la compra automática y ayuno intermitente.

MOTIVACIÓN EN COMUNIDAD
• Más retos de 30 días y de temporada, con clasificación y premios en la tienda.
• Ranking semanal con tus amigos.
• Publica tu progreso con fotos, historias y videos; da like, comenta y sigue a otros.
• Invita a un amigo y los dos ganan una semana de Premium.

ENTRENADORES REALES
• Contrata a un entrenador desde la app, chatea con él y recibe sus rutinas.

TU ENTRENADOR PERSONAL CON IA (PREMIUM)
• Pregúntale qué entrenar hoy, con cuánto peso y cómo mejorar.
• Pídele una rutina para casa, con mancuernas o para el gym, y la guarda en tu plan.

TU CUENTA, TUS DATOS
• Úsala sin cuenta o entra con tu correo, Google, Apple o Facebook para guardar una copia en la nube.
• Cálculos de salud con fuentes oficiales (OMS, CDC) y científicas dentro de la app.
• Sin anuncios. No vendemos tus datos.
• En 15 idiomas, con modo claro y oscuro.

Fitness Life no sustituye el consejo de un médico o nutricionista. Consulta a un profesional antes de empezar un programa de ejercicio o cambiar tu dieta.
```

### Novedades de esta versión (las dos tiendas)
```
• Premium gratis para todos hasta el 15 de enero: sin suscribirte y sin tarjeta.
• Nuevo: el Equipo Fitness Life publica cada día en la comunidad, en tu idioma.
• Nuevo: el Reto de 21 días de enero. Únete gratis y entrena o muévete 15 de los 21 días.
• Recordatorios para no perder tu racha.
• Comparte tu progreso con una tarjeta lista para redes.
• Videos de entrenadores en la ficha de cada ejercicio.
• Cientos de ejercicios nuevos con fotos, pasos y animaciones.
• Correcciones y mejoras generales.
```

---

## English

### App Store

**Name** (max 30): `Fitness Life: Gym & Nutrition`

**Subtitle** (max 30): `Workouts, meals and AI coach`

**Promotional text** (max 170):
```
Premium free until January 15, no card needed. Plus: the free 21-Day Challenge, calories from a photo of your plate and 800+ exercises with animations.
```

**Keywords** (max 100):
```
gym,workout,fitness,weightlifting,strength,calories,protein,trainer,ai,home,women,diet,challenge
```

**Description:** the one below, plus this ending (Apple requires it for subscriptions):
```
FITNESS LIFE PREMIUM
• Monthly: $4.99 per month, with the first month free for new subscribers.
• Yearly: $39.99 per year.
Payment is charged to your Apple account when you confirm the purchase (or when the free trial ends). The subscription renews automatically unless you cancel it at least 24 hours before the end of the period. You can manage and cancel it in your Apple account settings.

Terms of use: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#terminos
Privacy: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#privacidad
```

### Google Play

**Name** (max 30): `Fitness Life: Gym & Nutrition`

**Short description** (max 80):
```
Gym or home workouts, calories from a photo, a 21-day challenge and AI coach.
```

**Full description:** the one below, plus this ending:
```
FITNESS LIFE PREMIUM
Training is free. Premium adds the AI (personal trainer, meal plan, nutrition coach and meals calculated from a photo), hands-free workouts, the shopping list with barcode scanner, intermittent fasting and the weekly summary. Monthly plan with a 7-day free trial, or a yearly plan. Cancel anytime in Google Play.
```

### Description (both stores)
```
Fitness Life builds your strength plan in one minute, counts the calories on your plate from a photo and is with you for every workout, every meal and every record. At the gym, with dumbbells or at home with no equipment.

NEW: THE 21-DAY CHALLENGE
• Join free in one tap: train or move on 15 of the 21 days.
• Compete with the community on the challenge leaderboard.
• Share your challenge and your progress with cards ready for your stories.
• Reminders so you don't lose your streak.

YOUR PLAN, MADE FOR YOU
• Tell us your goal, level, days and where you train, and your plan is ready.
• Your plan moves forward every week with new phases and exercises.
• Sections for women and for pregnancy and postpartum.
• Sore knees, back, shoulders or wrists? We swap the exercises that load that area.

GUIDED WORKOUTS, HANDS-FREE
• Full-screen workouts: get ready, do your set and rest with a countdown.
• Hands-free (Premium): say "done" or "next" and the app moves on without touching your phone.
• 800+ exercises with photos, animations, clear steps and videos from real trainers.
• The app tells you when to add weight.
• Machine taken? Swap it instantly for another one for the same muscle.
• How do you feel today? Tired or full of energy, your workout adapts.
• No-equipment travel workouts in 15 to 20 minutes.
• A reminder the night before with tomorrow's workout.
• Rest or injury mode: pause your streak without losing it.

SEE AND SHARE YOUR PROGRESS
• Consistency, records, estimated 1RM, volume and body weight.
• A weekly summary every Sunday with a tip to improve (Premium).
• Day streak, activity calendar and a home screen widget.
• Badges and Gym Wrapped ready for your Instagram, Facebook and TikTok stories.
• Daily steps with a 30-day history, walks and bike rides with GPS, sleep and Health data.

NUTRITION MADE SIMPLE
• Calories, protein, carbs and fat with targets for your goal.
• Search the food table or add your own foods.
• Daily water with reminders and your own recipes.
• Free meal plans.
• Premium: snap a photo of your plate and the AI counts calories, protein, carbs and fat in seconds, a 7-day meal plan, an AI nutrition coach, barcode scanner, automatic shopping list and intermittent fasting.

A COMMUNITY THAT KEEPS YOU GOING
• More 30-day and seasonal challenges, with leaderboards and store rewards.
• A weekly ranking with your friends.
• Share your progress with photos, stories and videos; like, comment and follow others.
• Invite a friend and you both get a week of Premium.

REAL TRAINERS
• Hire a trainer in the app, chat with them and get their routines.

YOUR AI PERSONAL TRAINER (PREMIUM)
• Ask what to train today, how much weight to use and how to improve.
• Ask for a routine for home, with dumbbells or for the gym, and it's saved to your plan.

YOUR ACCOUNT, YOUR DATA
• Use it without an account, or sign in with email, Google, Apple or Facebook to keep a copy in the cloud.
• Health numbers from official (WHO, CDC) and scientific sources, shown in the app.
• No ads. We don't sell your data.
• In 15 languages, with light and dark mode.

Fitness Life does not replace the advice of a doctor or nutritionist. Talk to a professional before starting an exercise program or changing your diet.
```

### What's new (both stores)
```
• Premium free for everyone until January 15: no subscription, no card.
• New: the Fitness Life Team posts in the community every day, in your language.
• New: the 21-Day January Challenge. Join free and train or move on 15 of 21 days.
• Reminders so you don't lose your streak.
• Share your progress with a card ready for social media.
• Trainer videos on each exercise.
• Hundreds of new exercises with photos, steps and animations.
• Bug fixes and general improvements.
```

---

## Português

### App Store

**Nome** (máx. 30): `Fitness Life: Treino e Dieta`

**Subtítulo** (máx. 30): `Treinos, nutrição e coach IA`

**Texto promocional** (máx. 170):
```
Premium grátis até 15 de janeiro, sem cartão. E mais: Desafio de 21 dias grátis, calorias com uma foto do prato e mais de 800 exercícios com animações.
```

**Palavras-chave** (máx. 100):
```
academia,treino,musculacao,forca,calorias,proteina,personal,ia,casa,mulheres,dieta,jejum,desafio
```

**Descrição:** a de baixo, mais este final (a Apple exige para assinaturas):
```
FITNESS LIFE PREMIUM
• Mensal: US$ 4,99 por mês, com o primeiro mês grátis para novos assinantes.
• Anual: US$ 39,99 por ano.
O pagamento é cobrado na sua conta Apple ao confirmar a compra (ou ao terminar o teste grátis). A assinatura é renovada automaticamente, a menos que seja cancelada pelo menos 24 horas antes do fim do período. Você pode gerenciá-la e cancelá-la nos Ajustes da sua conta Apple.

Termos de uso: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#terminos
Privacidade: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#privacidad
```

### Google Play

**Nome** (máx. 30): `Fitness Life: Treino e Dieta`

**Descrição curta** (máx. 80):
```
Academia ou casa, calorias por foto, desafio de 21 dias e coach IA. Grátis!
```

**Descrição completa:** a de baixo, mais este final:
```
FITNESS LIFE PREMIUM
Treinar é grátis. O Premium adiciona a IA (personal trainer, plano de refeições, coach de nutrição e refeições calculadas por foto), o treino com mãos livres, a lista de compras com leitor de código de barras, o jejum intermitente e o resumo semanal. Plano mensal com 7 dias de teste grátis, ou plano anual. Cancele quando quiser no Google Play.
```

### Descrição (as duas lojas)
```
O Fitness Life monta seu plano de força em um minuto, conta as calorias do seu prato com uma foto e acompanha você em cada treino, cada refeição e cada recorde. Na academia, com halteres ou em casa sem equipamento.

NOVO: O DESAFIO DE 21 DIAS
• Participe grátis com um toque: treine ou se mexa em 15 dos 21 dias.
• Dispute com a comunidade na classificação do desafio.
• Compartilhe seu desafio e seu progresso com cartões prontos para os stories.
• Lembretes para não perder sua sequência.

SEU PLANO, DO SEU JEITO
• Diga seu objetivo, nível, dias e onde treina, e seu plano está pronto.
• Seu plano avança toda semana com novas fases e exercícios.
• Seções para mulheres e para gravidez e pós-parto.
• Dor no joelho, nas costas, nos ombros ou nos punhos? Trocamos os exercícios que forçam essa região.

TREINO GUIADO, COM MÃOS LIVRES
• Treino em tela cheia: prepare-se, faça sua série e descanse com contagem regressiva.
• Mãos livres (Premium): diga «pronto» ou «próximo» e o app avança sem tocar no celular.
• Mais de 800 exercícios com fotos, animações, passos claros e vídeos de treinadores de verdade.
• O app diz quando subir o peso.
• Aparelho ocupado? Troque na hora por outro do mesmo músculo.
• Como você se sente hoje? Cansado ou com energia, o treino se adapta.
• Treinos de viagem sem equipamento, de 15 a 20 minutos.
• Um aviso na noite anterior com o treino de amanhã.
• Modo descanso ou lesão: pause sua sequência sem perdê-la.

VEJA E COMPARTILHE SEU PROGRESSO
• Constância, recordes, 1RM estimado, volume e peso corporal.
• Resumo semanal todo domingo com uma dica para melhorar (Premium).
• Sequência de dias, calendário de atividade e widget na tela inicial.
• Insígnias e Gym Wrapped prontos para seus stories do Instagram, Facebook e TikTok.
• Passos de cada dia com histórico de 30 dias, caminhadas e pedaladas com GPS, sono e dados de Saúde.

NUTRIÇÃO SEM COMPLICAÇÃO
• Calorias, proteína, carboidratos e gordura com metas para o seu objetivo.
• Busque na tabela de alimentos ou adicione os seus.
• Água do dia com lembretes e suas receitas.
• Planos de refeições grátis.
• Premium: tire uma foto do prato e a IA calcula calorias, proteína, carboidratos e gordura em segundos, plano de refeições de 7 dias, coach de nutrição com IA, leitor de código de barras, lista de compras automática e jejum intermitente.

MOTIVAÇÃO EM COMUNIDADE
• Mais desafios de 30 dias e de temporada, com classificação e prêmios na loja.
• Ranking semanal com seus amigos.
• Publique seu progresso com fotos, stories e vídeos; curta, comente e siga outras pessoas.
• Convide um amigo e os dois ganham uma semana de Premium.

PERSONAIS DE VERDADE
• Contrate um personal pelo app, converse no chat e receba as rotinas dele.

SEU PERSONAL TRAINER COM IA (PREMIUM)
• Pergunte o que treinar hoje, com quanto peso e como melhorar.
• Peça uma rotina para casa, com halteres ou para a academia, e ela fica salva no seu plano.

SUA CONTA, SEUS DADOS
• Use sem conta ou entre com e-mail, Google, Apple ou Facebook para guardar uma cópia na nuvem.
• Cálculos de saúde com fontes oficiais (OMS, CDC) e científicas dentro do app.
• Sem anúncios. Não vendemos seus dados.
• Em 15 idiomas, com modo claro e escuro.

O Fitness Life não substitui o conselho de um médico ou nutricionista. Consulte um profissional antes de começar um programa de exercícios ou mudar sua dieta.
```

### Novidades desta versão (as duas lojas)
```
• Premium grátis para todos até 15 de janeiro: sem assinatura e sem cartão.
• Novo: a Equipe Fitness Life publica todos os dias na comunidade, no seu idioma.
• Novo: o Desafio de 21 dias de janeiro. Participe grátis e treine ou se mexa em 15 dos 21 dias.
• Lembretes para não perder sua sequência.
• Compartilhe seu progresso com um cartão pronto para as redes.
• Vídeos de treinadores na ficha de cada exercício.
• Centenas de exercícios novos com fotos, passos e animações.
• Correções e melhorias gerais.
```
