const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const {
  processImage,
  removeImageFiles,
  InvalidImageError,
  UPLOADS_DIR
} = require('./services/mediaService');
const manifest = require('./services/manifestService');

const PORT = process.env.PORT || 3000;
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 МБ

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const app = express();

app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOADS_DIR, {
  setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff')
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 2, // watermark и quality
    fieldSize: 1024
  }
});

app.post('/api/images', upload.single('image'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Файл не передан (поле "image")' });
  }

  const record = await processImage(req.file.buffer, {
    watermarkText: req.body.watermark,
    quality: req.body.quality
  });
  record.createdAt = new Date().toISOString();

  try {
    await manifest.add(record);
  } catch (err) {
    await removeImageFiles(record.id); // не оставляем файлы без записи
    throw err;
  }

  res.status(201).json(record);
});

app.get('/api/images', async (req, res) => {
  res.json(await manifest.readAll());
});

app.delete('/api/images/:id', async (req, res) => {
  const removed = await manifest.remove(req.params.id, removeImageFiles);
  if (!removed) {
    return res.status(404).json({ error: 'Изображение не найдено' });
  }
  res.status(204).end();
});

// Общий обработчик ошибок (обязательно 4 аргумента).
// Express 5 сам передаёт сюда ошибки из async-обработчиков.
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Файл превышает лимит 5 МБ' });
    }
    return res.status(400).json({ error: `Ошибка загрузки: ${err.code}` });
  }
  if (err instanceof InvalidImageError) {
    return res.status(400).json({ error: err.message });
  }
  // Некорректное тело multipart — ошибка клиента, а не сервера
  if (/multipart|unexpected end of form|malformed/i.test(err.message)) {
    return res.status(400).json({ error: 'Некорректный multipart-запрос' });
  }
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

app.listen(PORT, (err) => {
  if (err) throw err;
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});
