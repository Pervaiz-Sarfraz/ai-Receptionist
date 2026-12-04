const express = require('express');
const router = express.Router();
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { param, validationResult } = require('express-validator');
const { authenticateToken } = require('../middleware/auth');
const { getSupabase } = require('../db');
const logger = require('../utils/logger');

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key:    process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/** Verify actual image magic bytes so spoofed Content-Type headers are rejected. */
function hasValidImageMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
  // GIF: GIF87a or GIF89a
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') return true;
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
}

// Use memory storage so we can validate & stream to Cloudinary
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 }, // 10 MB per file, max 5 files
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG, PNG, WebP, and GIF images are allowed'), false);
  },
});

// ─── Upload a photo for a booking ───────────────────────────────────────────
router.post(
  '/booking/:bookingId',
  authenticateToken,
  [param('bookingId').isUUID().withMessage('Invalid booking ID')],
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
    next();
  },
  upload.array('photos', 5),
  async (req, res) => {
    try {
      const { bookingId } = req.params;
      const files = req.files;

      if (!files || files.length === 0) {
        return res.status(400).json({ error: 'No files uploaded' });
      }

      // Validate magic bytes before touching external storage
      for (const file of files) {
        if (!hasValidImageMagicBytes(file.buffer)) {
          return res.status(400).json({ error: 'Invalid or corrupted image file' });
        }
      }

      // Verify booking ownership BEFORE uploading to Cloudinary
      const supabase = getSupabase();
      const { data: booking } = await supabase
        .from('bookings')
        .select('photos')
        .eq('id', bookingId)
        .eq('business_id', req.user.business_id)
        .single();

      if (!booking) return res.status(404).json({ error: 'Booking not found' });

      const urls = await Promise.all(
        files.map(file => new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder: `ai-receptionist/bookings/${bookingId}`,
              resource_type: 'image',
              transformation: [{ quality: 'auto', fetch_format: 'auto', width: 1200, crop: 'limit' }],
            },
            (err, result) => {
              if (err) reject(err);
              else resolve(result.secure_url);
            }
          );
          stream.end(file.buffer);
        }))
      );

      const updatedPhotos = [...(booking.photos || []), ...urls];
      await supabase
        .from('bookings')
        .update({ photos: updatedPhotos })
        .eq('id', bookingId)
        .eq('business_id', req.user.business_id);

      res.json({ urls, total: updatedPhotos.length });
    } catch (err) {
      logger.error('Photo upload error:', err.message);
      res.status(500).json({ error: 'Upload failed. Please try again.' });
    }
  }
);

module.exports = router;
