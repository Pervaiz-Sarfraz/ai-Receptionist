const express = require('express');
const router = express.Router();
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { authenticateToken } = require('../middleware/auth');
const { getSupabase } = require('../db');
const logger = require('../utils/logger');

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key:    process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Use memory storage so we can stream to Cloudinary
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files allowed'), false);
  },
});

// ─── Upload a photo for a booking ───────────────────────────────────────────
router.post('/booking/:bookingId', authenticateToken, upload.array('photos', 5), async (req, res) => {
  try {
    const { bookingId } = req.params;
    const files = req.files;

    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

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

    // Append URLs to the booking
    const supabase = getSupabase();
    const { data: booking } = await supabase
      .from('bookings')
      .select('photos')
      .eq('id', bookingId)
      .eq('business_id', req.user.business_id)
      .single();

    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    const updatedPhotos = [...(booking.photos || []), ...urls];
    await supabase.from('bookings').update({ photos: updatedPhotos }).eq('id', bookingId);

    res.json({ urls, total: updatedPhotos.length });
  } catch (err) {
    logger.error('Photo upload error:', err.message);
    res.status(500).json({ error: 'Upload failed: ' + err.message });
  }
});

// ─── Upload a photo from an SMS (Twilio MMS) ────────────────────────────────
// Called internally — not an authenticated route
router.post('/sms', async (req, res) => {
  try {
    const { imageUrl, businessId } = req.body;
    if (!imageUrl) return res.status(400).json({ error: 'imageUrl required' });

    const result = await cloudinary.uploader.upload(imageUrl, {
      folder: `ai-receptionist/sms/${businessId}`,
      resource_type: 'image',
    });

    res.json({ url: result.secure_url });
  } catch (err) {
    logger.error('SMS photo upload error:', err.message);
    res.status(500).json({ error: 'Upload failed' });
  }
});

module.exports = router;
