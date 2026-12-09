# Textos de las tiendas (español, inglés y portugués)

Listos para copiar en **App Store Connect** y en **Google Play Console**. En cada tienda, primero llena el idioma principal (Español) y luego agrega los otros dos idiomas en la ficha:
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
| Google Play (teléfono) | 1080×1920 | [`google-play/es`](google-play/es), [`google-play/en`](google-play/en), [`google-play/pt`](google-play/pt) |

El ícono (`google-play/icon-512.png`) y el gráfico de funciones (`google-play/feature-graphic.png`) sirven para los tres idiomas.

---

## Español

### App Store

**Nombre** (máx. 30): `Fitness Life: Gym y Nutrición`

**Subtítulo** (máx. 30): `Rutinas, nutrición y coach IA`

**Texto promocional** (máx. 170):
```
Nuevo: pasos claros para hacer cada ejercicio, un entreno más sencillo y fuentes científicas para cada cálculo de salud. Prueba Premium 7 días gratis.
```

**Palabras clave** (máx. 100):
```
gym,rutinas,gimnasio,pesas,fuerza,calorias,proteina,entrenador,casa,mujeres,dieta,ayuno,retos,pasos
```

**Descripción:** la de abajo, más este final (Apple lo exige para las suscripciones):
```
FITNESS LIFE PREMIUM
• Mensual: 4,99 USD al mes, con 7 días de prueba gratis para nuevos suscriptores.
• Anual: 39,99 USD al año.
El pago se carga a tu cuenta de Apple al confirmar la compra (o al terminar la prueba gratis). La suscripción se renueva sola salvo que la canceles al menos 24 horas antes del final del periodo. Puedes gestionarla y cancelarla en los Ajustes de tu cuenta de Apple.

Términos de uso: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#terminos
Privacidad: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#privacidad
```

### Google Play

**Nombre** (máx. 30): `Fitness Life: Gym y Nutrición`

**Descripción breve** (máx. 80):
```
Rutinas de gym o casa, entreno guiado, nutrición y coach IA. ¡Empieza gratis!
```

**Descripción completa:** la de abajo, más este final:
```
FITNESS LIFE PREMIUM
Entrenar es gratis. Premium añade la IA (entrenador personal, plan de comidas, coach de nutrición y comidas calculadas desde una foto), el entreno manos libres, la lista de la compra con escáner de código de barras, el ayuno intermitente y el resumen semanal. Plan mensual con 7 días de prueba gratis, o plan anual. Cancela cuando quieras desde Google Play.
```

### Descripción (las dos tiendas)
```
Fitness Life arma tu plan de fuerza en un minuto y te acompaña en cada entreno, cada comida y cada récord. En el gimnasio, con mancuernas o en casa sin material.

TU PLAN, A TU MEDIDA
• Dinos tu objetivo, tu nivel, tus días y dónde entrenas, y tu plan está listo.
• Tu plan avanza cada semana con nuevas fases y ejercicios.
• Secciones para mujeres y para el embarazo y el posparto.
• ¿Molestias en rodillas, espalda, hombros o muñecas? Cambiamos los ejercicios que cargan esa zona.

ENTRENA GUIADO, ¡Y MANOS LIBRES!
• Entreno a pantalla completa: prepárate, haz tu serie y descansa con cuenta atrás.
• Manos libres (Premium): di «listo» o «siguiente» y la app avanza sin tocar el teléfono.
• Fotos, animaciones y pasos claros de cómo hacer cada ejercicio.
• La app te dice cuándo subir de peso.
• ¿Máquina ocupada? Cámbiala al instante por otra del mismo músculo.
• ¿Cómo te sientes hoy? Cansado o con energía, el entreno se adapta.
• Calculadora del gym: discos para la barra y tu peso máximo.
• Entrenos de viaje sin material, de 15 a 20 minutos.
• Un aviso la noche antes con el entreno de mañana.
• Modo descanso o lesión: pausa tu racha sin perderla.
• Tu música en un toque, y funciona sin internet.

MIRA Y COMPARTE TU PROGRESO
• Constancia, récords, 1RM estimado, volumen y peso corporal.
• Resumen semanal cada domingo con un consejo para mejorar (Premium).
• Racha de días, calendario de actividad y widget en tu pantalla de inicio.
• Insignias y Gym Wrapped listos para tus historias de Instagram, Facebook y TikTok.
• Antes y después con tus fotos.
• Pasos de cada día con historial de 30 días, caminatas y paseos en bici con GPS, sueño y datos de Salud.

NUTRICIÓN SIN COMPLICARTE
• Calorías, proteína, carbohidratos y grasa con objetivos según tu meta.
• Busca en la tabla de alimentos o añade los tuyos.
• Agua del día con recordatorios y tus recetas.
• Planes de comidas gratis.
• Premium: foto de tu comida y la IA calcula los macros, plan de comidas de 7 días, coach de nutrición con IA, escáner de código de barras, lista de la compra automática y ayuno intermitente.

MOTIVACIÓN EN COMUNIDAD
• Retos de 30 días y de temporada, como «25 días hasta Navidad», con clasificación y premios en la tienda.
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
• Cálculos de salud basados en guías oficiales (OMS, CDC) y estudios científicos, con sus fuentes dentro de la app.
• Sin anuncios. No vendemos tus datos.
• En 15 idiomas, con modo claro y oscuro.

Fitness Life no sustituye el consejo de un médico o nutricionista. Consulta a un profesional antes de empezar un programa de ejercicio o cambiar tu dieta.
```

### Novedades de esta versión (las dos tiendas)
```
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
New: clear steps for every exercise, simpler workouts and scientific sources for every health number. Try Premium free for 7 days.
```

**Keywords** (max 100):
```
gym,workout,fitness,weightlifting,strength,calories,protein,trainer,home,women,diet,fasting,steps
```

**Description:** the one below, plus this ending (Apple requires it for subscriptions):
```
FITNESS LIFE PREMIUM
• Monthly: $4.99 per month, with a 7-day free trial for new subscribers.
• Yearly: $39.99 per year.
Payment is charged to your Apple account when you confirm the purchase (or when the free trial ends). The subscription renews automatically unless you cancel it at least 24 hours before the end of the period. You can manage and cancel it in your Apple account settings.

Terms of use: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#terminos
Privacy: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#privacidad
```

### Google Play

**Name** (max 30): `Fitness Life: Gym & Nutrition`

**Short description** (max 80):
```
Gym or home workouts, guided training, nutrition and an AI coach. Start free!
```

**Full description:** the one below, plus this ending:
```
FITNESS LIFE PREMIUM
Training is free. Premium adds the AI (personal trainer, meal plan, nutrition coach and meals calculated from a photo), hands-free workouts, the shopping list with barcode scanner, intermittent fasting and the weekly summary. Monthly plan with a 7-day free trial, or a yearly plan. Cancel anytime in Google Play.
```

### Description (both stores)
```
Fitness Life builds your strength plan in one minute and is with you for every workout, every meal and every record. At the gym, with dumbbells or at home with no equipment.

YOUR PLAN, MADE FOR YOU
• Tell us your goal, level, days and where you train, and your plan is ready.
• Your plan moves forward every week with new phases and exercises.
• Sections for women and for pregnancy and postpartum.
• Sore knees, back, shoulders or wrists? We swap the exercises that load that area.

GUIDED WORKOUTS, HANDS-FREE
• Full-screen workouts: get ready, do your set and rest with a countdown.
• Hands-free (Premium): say "done" or "next" and the app moves on without touching your phone.
• Photos, animations and clear steps showing how to do every exercise.
• The app tells you when to add weight.
• Machine taken? Swap it instantly for another one for the same muscle.
• How do you feel today? Tired or full of energy, your workout adapts.
• Gym calculator: plates for the bar and your one-rep max.
• No-equipment travel workouts in 15 to 20 minutes.
• A reminder the night before with tomorrow's workout.
• Rest or injury mode: pause your streak without losing it.
• Your music in one tap, and it works offline.

SEE AND SHARE YOUR PROGRESS
• Consistency, records, estimated 1RM, volume and body weight.
• A weekly summary every Sunday with a tip to improve (Premium).
• Day streak, activity calendar and a home screen widget.
• Badges and Gym Wrapped ready for your Instagram, Facebook and TikTok stories.
• Before and after with your photos.
• Daily steps with a 30-day history, walks and bike rides with GPS, sleep and Health data.

NUTRITION MADE SIMPLE
• Calories, protein, carbs and fat with targets for your goal.
• Search the food table or add your own foods.
• Daily water with reminders and your own recipes.
• Free meal plans.
• Premium: snap your meal and the AI counts the macros, a 7-day meal plan, an AI nutrition coach, barcode scanner, automatic shopping list and intermittent fasting.

A COMMUNITY THAT KEEPS YOU GOING
• 30-day and seasonal challenges, like "25 Days to Christmas", with leaderboards and store rewards.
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
• Health numbers based on official guidelines (WHO, CDC) and scientific studies, with their sources inside the app.
• No ads. We don't sell your data.
• In 15 languages, with light and dark mode.

Fitness Life does not replace the advice of a doctor or nutritionist. Talk to a professional before starting an exercise program or changing your diet.
```

### What's new (both stores)
```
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
Novo: passos claros para cada exercício, treino mais simples e fontes científicas para cada cálculo de saúde. Teste o Premium grátis por 7 dias.
```

**Palavras-chave** (máx. 100):
```
academia,treino,musculacao,forca,calorias,proteina,personal,casa,mulheres,dieta,jejum,desafios
```

**Descrição:** a de baixo, mais este final (a Apple exige para assinaturas):
```
FITNESS LIFE PREMIUM
• Mensal: US$ 4,99 por mês, com 7 dias de teste grátis para novos assinantes.
• Anual: US$ 39,99 por ano.
O pagamento é cobrado na sua conta Apple ao confirmar a compra (ou ao terminar o teste grátis). A assinatura é renovada automaticamente, a menos que seja cancelada pelo menos 24 horas antes do fim do período. Você pode gerenciá-la e cancelá-la nos Ajustes da sua conta Apple.

Termos de uso: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#terminos
Privacidade: https://newfitneeslife29-commits.github.io/fitness-life-ai/legal.html#privacidad
```

### Google Play

**Nome** (máx. 30): `Fitness Life: Treino e Dieta`

**Descrição curta** (máx. 80):
```
Treinos na academia ou em casa, treino guiado, nutrição e coach com IA. Grátis!
```

**Descrição completa:** a de baixo, mais este final:
```
FITNESS LIFE PREMIUM
Treinar é grátis. O Premium adiciona a IA (personal trainer, plano de refeições, coach de nutrição e refeições calculadas por foto), o treino com mãos livres, a lista de compras com leitor de código de barras, o jejum intermitente e o resumo semanal. Plano mensal com 7 dias de teste grátis, ou plano anual. Cancele quando quiser no Google Play.
```

### Descrição (as duas lojas)
```
O Fitness Life monta seu plano de força em um minuto e acompanha você em cada treino, cada refeição e cada recorde. Na academia, com halteres ou em casa sem equipamento.

SEU PLANO, DO SEU JEITO
• Diga seu objetivo, nível, dias e onde treina, e seu plano está pronto.
• Seu plano avança toda semana com novas fases e exercícios.
• Seções para mulheres e para gravidez e pós-parto.
• Dor no joelho, nas costas, nos ombros ou nos punhos? Trocamos os exercícios que forçam essa região.

TREINO GUIADO, COM MÃOS LIVRES
• Treino em tela cheia: prepare-se, faça sua série e descanse com contagem regressiva.
• Mãos livres (Premium): diga «pronto» ou «próximo» e o app avança sem tocar no celular.
• Fotos, animações e passos claros de como fazer cada exercício.
• O app diz quando subir o peso.
• Aparelho ocupado? Troque na hora por outro do mesmo músculo.
• Como você se sente hoje? Cansado ou com energia, o treino se adapta.
• Calculadora da academia: anilhas para a barra e seu peso máximo.
• Treinos de viagem sem equipamento, de 15 a 20 minutos.
• Um aviso na noite anterior com o treino de amanhã.
• Modo descanso ou lesão: pause sua sequência sem perdê-la.
• Sua música em um toque, e funciona sem internet.

VEJA E COMPARTILHE SEU PROGRESSO
• Constância, recordes, 1RM estimado, volume e peso corporal.
• Resumo semanal todo domingo com uma dica para melhorar (Premium).
• Sequência de dias, calendário de atividade e widget na tela inicial.
• Insígnias e Gym Wrapped prontos para seus stories do Instagram, Facebook e TikTok.
• Antes e depois com suas fotos.
• Passos de cada dia com histórico de 30 dias, caminhadas e pedaladas com GPS, sono e dados de Saúde.

NUTRIÇÃO SEM COMPLICAÇÃO
• Calorias, proteína, carboidratos e gordura com metas para o seu objetivo.
• Busque na tabela de alimentos ou adicione os seus.
• Água do dia com lembretes e suas receitas.
• Planos de refeições grátis.
• Premium: foto da refeição e a IA calcula os macros, plano de refeições de 7 dias, coach de nutrição com IA, leitor de código de barras, lista de compras automática e jejum intermitente.

MOTIVAÇÃO EM COMUNIDADE
• Desafios de 30 dias e de temporada, como «25 dias até o Natal», com classificação e prêmios na loja.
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
• Cálculos de saúde baseados em diretrizes oficiais (OMS, CDC) e estudos científicos, com as fontes dentro do app.
• Sem anúncios. Não vendemos seus dados.
• Em 15 idiomas, com modo claro e escuro.

O Fitness Life não substitui o conselho de um médico ou nutricionista. Consulte um profissional antes de começar um programa de exercícios ou mudar sua dieta.
```

### Novidades desta versão (as duas lojas)
```
• Novo: o Desafio de 21 dias de janeiro. Participe grátis e treine ou se mexa em 15 dos 21 dias.
• Lembretes para não perder sua sequência.
• Compartilhe seu progresso com um cartão pronto para as redes.
• Vídeos de treinadores na ficha de cada exercício.
• Centenas de exercícios novos com fotos, passos e animações.
• Correções e melhorias gerais.
```
