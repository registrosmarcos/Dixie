(function (global) {
  'use strict';

  const AppDixie = (global.AppDixie = global.AppDixie || {});

  function estimateDataUrlSizeKB(dataUrl) {
    if (!dataUrl) return 0;
    const base64Part = dataUrl.split(',')[1] || '';
    const bytes = Math.round((base64Part.length * 3) / 4);
    return Math.max(1, Math.round(bytes / 1024));
  }

  /**
   * Compresses an image File using an HTMLCanvasElement so mobile uploads stay fast (~80-200 KB).
   */
  function compressImageFile(file, options) {
    const opts = options || {};
    const maxWidth = opts.maxWidth || 1024;
    const quality = opts.quality || 0.74;

    return new Promise(function (resolve, reject) {
      if (!file) {
        reject(new Error('No se seleccionó ninguna imagen.'));
        return;
      }

      const reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('No se pudo leer el archivo de imagen.'));
      };
      reader.onload = function (ev) {
        const img = new Image();
        img.onerror = function () {
          reject(new Error('El archivo no es una imagen válida.'));
        };
        img.onload = function () {
          let targetW = img.width;
          let targetH = img.height;
          if (targetW > maxWidth) {
            targetH = Math.round((targetH * maxWidth) / targetW);
            targetW = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({
            dataUrl: dataUrl,
            sizeKB: estimateDataUrlSizeKB(dataUrl),
            width: targetW,
            height: targetH
          });
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Captures live GPS coordinates via navigator.geolocation.
   */
  function captureGeolocation(options) {
    const opts = options || {};
    const timeout = opts.timeout || 12000;

    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) {
        reject(new Error('Este navegador o dispositivo no soporta geolocalización.'));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        function (pos) {
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracy: Math.round(pos.coords.accuracy || 0),
            capturedAt: new Date().toISOString(),
            isSimulated: false
          });
        },
        function (err) {
          let message = 'No se pudo obtener la ubicación GPS.';
          if (err && err.code === 1) {
            message = 'Permiso de ubicación denegado. Activa el GPS para este navegador.';
          } else if (err && err.code === 2) {
            message = 'Señal GPS no disponible en este momento.';
          } else if (err && err.code === 3) {
            message = 'Tiempo de espera agotado buscando señal GPS.';
          }
          reject(new Error(message));
        },
        {
          enableHighAccuracy: true,
          timeout: timeout,
          maximumAge: 0
        }
      );
    });
  }

  /**
   * Creates a realistic simulated GPS point ~180-450 m from home (for desktop/local testing).
   */
  function createSimulatedLocation(homeLocation) {
    const baseLat = homeLocation && typeof homeLocation.lat === 'number' ? homeLocation.lat : 40.4153;
    const baseLng = homeLocation && typeof homeLocation.lng === 'number' ? homeLocation.lng : -3.6845;
    const angle = Math.random() * Math.PI * 2;
    const distanceDeg = 0.0018 + Math.random() * 0.0022; // ~200-440 m
    const lat = Number((baseLat + Math.cos(angle) * distanceDeg).toFixed(6));
    const lng = Number((baseLng + Math.sin(angle) * distanceDeg * 1.2).toFixed(6));

    return {
      lat: lat,
      lng: lng,
      accuracy: 15,
      capturedAt: new Date().toISOString(),
      isSimulated: true
    };
  }

  /**
   * Generates a crisp canvas photo showing Dixie on a park walk with timestamp metadata.
   * Useful for demo data and desktop testing when no camera is attached.
   */
  function generateDemoPhotoDataUrl(params) {
    const opts = params || {};
    const childName = opts.childName || 'Familia';
    const dateLabel = opts.dateLabel || 'Hoy';
    const timeLabel = opts.timeLabel || '18:30';
    const distanceLabel = opts.distanceLabel || '280 m de casa';
    const accentColor = opts.accentColor || '#2563EB';

    const width = 640;
    const height = 440;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.65);
    sky.addColorStop(0, '#BAE6FD');
    sky.addColorStop(1, '#E0F2FE');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Sun
    ctx.beginPath();
    ctx.arc(540, 82, 36, 0, Math.PI * 2);
    ctx.fillStyle = '#FDE047';
    ctx.fill();

    // Rolling park hills
    ctx.beginPath();
    ctx.moveTo(0, 270);
    ctx.quadraticCurveTo(180, 220, 360, 265);
    ctx.quadraticCurveTo(500, 295, 640, 245);
    ctx.lineTo(640, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fillStyle = '#86EFAC';
    ctx.fill();

    // Walking path
    ctx.beginPath();
    ctx.moveTo(190, height);
    ctx.quadraticCurveTo(290, 330, 340, 260);
    ctx.lineTo(390, 265);
    ctx.quadraticCurveTo(360, 340, 440, height);
    ctx.closePath();
    ctx.fillStyle = '#FDE68A';
    ctx.fill();

    // Stylized trees
    const trees = [
      { x: 95, y: 240, r: 44 },
      { x: 525, y: 235, r: 50 }
    ];
    trees.forEach(function (t) {
      ctx.fillStyle = '#78350F';
      ctx.fillRect(t.x - 8, t.y, 16, 48);
      ctx.beginPath();
      ctx.arc(t.x, t.y - 12, t.r, 0, Math.PI * 2);
      ctx.fillStyle = '#22C55E';
      ctx.fill();
    });

    // Cute Dixie silhouette in foreground
    ctx.save();
    ctx.translate(310, 275);
    // Shadow
    ctx.beginPath();
    ctx.ellipse(0, 62, 58, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fill();
    // Body
    ctx.beginPath();
    ctx.ellipse(-6, 18, 46, 28, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#F59E0B';
    ctx.fill();
    // Legs
    ctx.fillStyle = '#D97706';
    ctx.fillRect(-36, 30, 12, 30);
    ctx.fillRect(-14, 32, 12, 28);
    ctx.fillRect(10, 32, 12, 28);
    ctx.fillRect(26, 30, 12, 30);
    // Tail
    ctx.beginPath();
    ctx.moveTo(-48, 8);
    ctx.quadraticCurveTo(-74, -22, -56, -34);
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#D97706';
    ctx.stroke();
    // Head
    ctx.beginPath();
    ctx.arc(38, -14, 28, 0, Math.PI * 2);
    ctx.fillStyle = '#FBBF24';
    ctx.fill();
    // Ear
    ctx.beginPath();
    ctx.ellipse(22, -10, 10, 20, 0.25, 0, Math.PI * 2);
    ctx.fillStyle = '#78350F';
    ctx.fill();
    // Eye & nose
    ctx.beginPath();
    ctx.arc(46, -18, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(63, -10, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    // Red collar
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(18, 4, 34, 8);
    ctx.restore();

    // Bottom info banner
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(0, height - 74, width, 74);

    ctx.fillStyle = accentColor;
    ctx.fillRect(0, height - 74, 10, 74);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
    ctx.fillText('Paseo de Dixie • ' + childName, 24, height - 42);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '15px system-ui, -apple-system, sans-serif';
    ctx.fillText(dateLabel + ' · ' + timeLabel + ' · 📍 ' + distanceLabel, 24, height - 18);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    return {
      dataUrl: dataUrl,
      sizeKB: estimateDataUrlSizeKB(dataUrl)
    };
  }

  function getOsmEmbedUrl(lat, lng) {
    const delta = 0.0032;
    const left = (lng - delta).toFixed(6);
    const bottom = (lat - delta).toFixed(6);
    const right = (lng + delta).toFixed(6);
    const top = (lat + delta).toFixed(6);
    return (
      'https://www.openstreetmap.org/export/embed.html?bbox=' +
      encodeURIComponent(left + ',' + bottom + ',' + right + ',' + top) +
      '&layer=mapnik&marker=' +
      encodeURIComponent(lat + ',' + lng)
    );
  }

  function getGoogleMapsUrl(lat, lng) {
    return 'https://www.google.com/maps?q=' + encodeURIComponent(lat + ',' + lng);
  }

  AppDixie.Media = {
    compressImageFile: compressImageFile,
    captureGeolocation: captureGeolocation,
    createSimulatedLocation: createSimulatedLocation,
    generateDemoPhotoDataUrl: generateDemoPhotoDataUrl,
    getOsmEmbedUrl: getOsmEmbedUrl,
    getGoogleMapsUrl: getGoogleMapsUrl
  };
})(window);
