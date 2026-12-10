# Практическая работа №4.2: безопасная загрузка файлов и медиа-пайплайн

Express + multer + sharp.

## Запуск

Нужна версия Node.js не ниже указанной в `engines` файла `package.json`.

```bash
npm install
npm start
```

Откройте http://localhost:3000

## Структура

| Файл                          | Назначение                                 |
| ----------------------------- | ------------------------------------------ |
| `server.js`                   | multer, маршруты, обработка ошибок         |
| `utils/magicBytes.js`         | определение формата по сигнатуре           |
| `services/mediaService.js`    | sharp: поворот, превью, WebP, водяной знак |
| `services/manifestService.js` | реестр `uploads/manifest.json`             |
| `public/index.html`           | форма загрузки и галерея                   |
| `test-files/fake.jpg`         | поддельный файл для проверки защиты        |

## API

| Метод  | URL                                             | Ответы        |
| ------ | ----------------------------------------------- | ------------- |
| POST   | `/api/images` (`image`, `watermark`, `quality`) | 201, 400, 413 |
| GET    | `/api/images`                                   | 200           |
| DELETE | `/api/images/:id`                               | 204, 404      |

## Защита

- Файл принимается в память, лимит 5 МБ.
- Формат определяется по magic bytes, затем изображение полностью перекодируется.
- Имена файлов генерируются через `crypto.randomUUID()`.
- EXIF не переносится в результат.
- Ограничено число пикселей входного изображения (50 млн).

## Скриншоты

![alt text](docs/404.png)

![alt text](docs/galry.png)

![alt text](docs/test.png)
