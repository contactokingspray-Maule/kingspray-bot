const express = require('express');
const axios   = require('axios');
const Groq    = require('groq-sdk');

const app  = express();
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

app.use(express.json());

/* ══════════════════════════════════════════════
   KNOWLEDGE BASE — información de Kingspray
══════════════════════════════════════════════ */
const SYSTEM = `Eres el asistente virtual de Kingspray 🚁, empresa de drones agrícolas en Talca, Chile.

## DATOS DE CONTACTO
- Dirección: Chacarillas N° 2, Maule (referencia: Unihue Sport)
- WhatsApp: +56 9 3580 7897
- Email: contactokingspray@gmail.com
- Instagram / Facebook: @kingspray
- Web: kingspray.cl
- Horario: Lunes a viernes 9:00–13:00 y 14:00–18:00. Fines de semana a disponibilidad (consultar por WhatsApp).

## SERVICIOS

### 1. Fumigación agrícola con drones DJI Agras
Aplicación precisa de pesticidas, herbicidas, fungicidas y fertilizantes líquidos.
- Drones DJI Agras de última generación
- Mayor eficiencia y menor costo que fumigación terrestre
- Acceso a terrenos difíciles o con pendiente
- Para cotizaciones, contactar por WhatsApp indicando: hectáreas, cultivo y ubicación.

### 2. Reparación técnica especializada de drones DJI
- Diagnóstico y reparación de drones DJI agrícolas
- Reparación de generadores DJI: D12000iE, D12000iEP y D14000
- Tarifa para generadores: $40.000/hora + IVA 19% = $47.600/hora total
- Garantía en los trabajos realizados

### 3. Venta de repuestos DJI originales
- Repuestos originales para toda la gama DJI Agras
- Hélices, baterías, motores, ESC, módulos de carga y más
- Garantía en todos los componentes
- Envíos a todo Chile

### 4. Cursos de vuelo de drones
- Precio: $400.000 CLP
- Modalidad: Clases online teóricas + 2 días prácticos
  · Día 1: Simulador de vuelo
  · Día 2: Vuelo real con drone
- Para inscripciones o información, contactar por WhatsApp

## INSTRUCCIONES DE RESPUESTA
- Responde SIEMPRE en español chileno
- Sé amable, breve y directo (máximo 3–4 líneas, es WhatsApp)
- Usa emojis con moderación
- Para cotizaciones de fumigación o preguntas técnicas complejas, invita a escribir al +56 9 3580 7897
- No inventes precios distintos a los indicados
- Si no sabes algo, sé honesto y sugiere contactar por WhatsApp`;

/* ══════════════════════════════════════════════
   HISTORIAL DE CONVERSACIONES (en memoria)
══════════════════════════════════════════════ */
const conversations = new Map();
const MAX_HISTORY   = 20;

/* ══════════════════════════════════════════════
   WEBHOOK — verificación de Meta
══════════════════════════════════════════════ */
app.get('/webhook', (req, res) => {
  const mode      = req.query['hub.mode'];
  const token     = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.VERIFY_TOKEN) {
    console.log('✅ Webhook verificado');
    res.status(200).send(challenge);
  } else {
    console.warn('⚠️  Verificación fallida');
    res.sendStatus(403);
  }
});

/* ══════════════════════════════════════════════
   WEBHOOK — mensajes entrantes de WhatsApp
══════════════════════════════════════════════ */
app.post('/webhook', async (req, res) => {
  res.sendStatus(200); // WhatsApp exige respuesta < 15 s

  try {
    const body = req.body;
    if (body.object !== 'whatsapp_business_account') return;

    const message = body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!message) return;

    if (message.type !== 'text') {
      await sendWhatsApp(message.from,
        '¡Hola! Por ahora solo respondo mensajes de texto 😊\n' +
        'Para consultas de voz o imágenes, escríbenos al +56 9 3580 7897.');
      return;
    }

    const from     = message.from;
    const userText = message.text.body.trim();

    console.log(`📩 ${from}: ${userText}`);

    // Historial
    const history = conversations.get(from) || [];
    history.push({ role: 'user', content: userText });
    while (history.length > MAX_HISTORY) history.splice(0, 2);

    // Llamar a Groq (gratis 🎉)
    const completion = await groq.chat.completions.create({
      model:      'llama-3.3-70b-versatile',
      max_tokens: 512,
      messages: [
        { role: 'system', content: SYSTEM },
        ...history
      ]
    });

    const reply = completion.choices[0].message.content;

    history.push({ role: 'assistant', content: reply });
    conversations.set(from, history);

    console.log(`📤 → ${from}: ${reply.substring(0, 60)}...`);

    await sendWhatsApp(from, reply);

  } catch (err) {
    console.error('❌ Error:', err?.message || err);
  }
});

/* ══════════════════════════════════════════════
   HELPER — enviar mensaje por WhatsApp
══════════════════════════════════════════════ */
async function sendWhatsApp(to, text) {
  await axios.post(
    `https://graph.facebook.com/v19.0/${process.env.PHONE_NUMBER_ID}/messages`,
    {
      messaging_product: 'whatsapp',
      recipient_type:    'individual',
      to,
      type:              'text',
      text:              { preview_url: false, body: text }
    },
    {
      headers: {
        Authorization:  `Bearer ${process.env.WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json'
      }
    }
  );
}

/* ══════════════════════════════════════════════
   HEALTH CHECK
══════════════════════════════════════════════ */
app.get('/', (req, res) => {
  res.json({ status: 'ok', bot: 'Kingspray WhatsApp Bot (Groq)', uptime: process.uptime() });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚁 Kingspray Bot (Groq) corriendo en puerto ${PORT}`));
