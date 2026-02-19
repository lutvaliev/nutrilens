let imageBase64 = null;

const uploadZone     = document.getElementById('uploadZone');
const cameraInput    = document.getElementById('cameraInput');
const galleryInput   = document.getElementById('galleryInput');
const previewSection = document.getElementById('previewSection');
const previewImg     = document.getElementById('previewImg');
const analyzeBtn     = document.getElementById('analyzeBtn');
const loadingEl      = document.getElementById('loading');
const resultsEl      = document.getElementById('results');
const errorCard      = document.getElementById('errorCard');
const processingNote = document.getElementById('processingNote');

// ===== FILE INPUT LISTENERS =====
cameraInput.addEventListener('change', function () {
  if (this.files && this.files[0]) loadFile(this.files[0]);
});

galleryInput.addEventListener('change', function () {
  if (this.files && this.files[0]) loadFile(this.files[0]);
});

// ===== ANALYZE BUTTON =====
analyzeBtn.addEventListener('click', analyze);

// ===== DRAG & DROP =====
uploadZone.addEventListener('dragover', function (e) {
  e.preventDefault();
  e.stopPropagation();
  uploadZone.classList.add('drag-over');
});

uploadZone.addEventListener('dragleave', function (e) {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
});

uploadZone.addEventListener('drop', function (e) {
  e.preventDefault();
  e.stopPropagation();
  uploadZone.classList.remove('drag-over');

  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) {
    loadFile(file);
  } else {
    alert('Please drop an image file.');
  }
});

// ===== IMAGE RESIZE (IMPORTANT FOR IPHONE LARGE PHOTOS) =====
function resizeToBase64(file, callback) {
  processingNote.style.display = 'block';
  const MAX = 1024;

  const reader = new FileReader();

  reader.onload = function (ev) {
    const img = new Image();

    img.onload = function () {
      let w = img.naturalWidth;
      let h = img.naturalHeight;

      if (w > MAX || h > MAX) {
        if (w >= h) {
          h = Math.round((h * MAX) / w);
          w = MAX;
        } else {
          w = Math.round((w * MAX) / h);
          h = MAX;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;

      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

      processingNote.style.display = 'none';
      callback(dataUrl.split(',')[1]);
    };

    img.onerror = function () {
      processingNote.style.display = 'none';
      alert('Failed to load image. Please try another photo.');
    };

    img.src = ev.target.result;
  };

  reader.onerror = function () {
    processingNote.style.display = 'none';
    alert('Failed to read file. Please try again.');
  };

  reader.readAsDataURL(file);
}

// ===== LOAD FILE =====
function loadFile(file) {
  previewImg.src = URL.createObjectURL(file);

  resizeToBase64(file, function (b64) {
    imageBase64 = b64;

    uploadZone.style.display = 'none';
    previewSection.style.display = 'block';
    errorCard.style.display = 'none';
    resultsEl.style.display = 'none';

    setTimeout(function () {
      previewSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  });
}

// ===== ANALYZE FUNCTION =====
async function analyze() {
  if (!imageBase64) {
    alert('Please select a photo first.');
    return;
  }

  analyzeBtn.disabled = true;
  previewSection.style.display = 'none';
  loadingEl.style.display = 'block';
  errorCard.style.display = 'none';
  resultsEl.style.display = 'none';

  window.scrollTo({ top: 0, behavior: 'smooth' });

  const prompt = `You are a professional nutritionist. Analyze the food in this image.
Return ONLY a raw JSON object. No markdown, no code fences, no explanation. Start with { and end with }.

Use this exact structure (all fields required, use 0 if unknown):
{"food_name":"...","serving":"e.g. 1 medium apple ~182g","calories":95,"protein_g":0.5,"carbs_g":25.1,"fat_g":0.3,"fiber_g":4.4,"sugar_g":18.9,"sodium_mg":2,"saturated_fat_g":0.1,"cholesterol_mg":0,"potassium_mg":195,"vitamins":[{"name":"Vitamin C","amount":"8.4mg"},{"name":"Vitamin A","amount":"98 IU"},{"name":"Vitamin K","amount":"3.2mcg"},{"name":"Folate","amount":"5mcg"},{"name":"Vitamin B6","amount":"0.1mg"},{"name":"Iron","amount":"0.2mg"},{"name":"Calcium","amount":"11mg"},{"name":"Magnesium","amount":"9mg"}],"note":"Short note about the food and accuracy of this estimate."}

If no food is visible, return exactly: {"error":"No food detected in this image"}`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1200,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: imageBase64
              }
            },
            { type: 'text', text: prompt }
          ]
        }]
      })
    });

    if (!response.ok) {
      let msg = 'Server error (' + response.status + ')';
      try {
        const e = await response.json();
        msg = e?.error?.message || msg;
      } catch (_) {}
      throw new Error(msg);
    }

    const data = await response.json();

    if (!data.content || !data.content.length) {
      throw new Error('No response received. Please try again.');
    }

    const raw = data.content.map(b => b.text || '').join('').trim();

    let jsonStr = raw;
    const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);

    if (fence) {
      jsonStr = fence[1].trim();
    } else {
      const s = raw.indexOf('{');
      const e = raw.lastIndexOf('}');
      if (s !== -1 && e > s) jsonStr = raw.slice(s, e + 1);
    }

    let json;

    try {
      json = JSON.parse(jsonStr);
    } catch (pe) {
      throw new Error('Unexpected response format.');
    }

    if (json.error) throw new Error(json.error);

    renderResults(json);

  } catch (err) {
    loadingEl.style.display = 'none';
    errorCard.style.display = 'block';
    document.getElementById('errorMsg').textContent =
      err.message || 'Something went wrong. Please try again.';
  }
}

// ===== RENDER RESULTS =====
function renderResults(d) {
  loadingEl.style.display = 'none';

  document.getElementById('resultFoodName').textContent = d.food_name || 'Unknown food';
  document.getElementById('servingBadge').textContent = d.serving || 'estimated serving';
  document.getElementById('macroCalories').textContent = d.calories ?? '—';
  document.getElementById('macroProtein').textContent = d.protein_g ?? '—';
  document.getElementById('macroCarbs').textContent = d.carbs_g ?? '—';
  document.getElementById('macroFat').textContent = d.fat_g ?? '—';

  document.getElementById('aiNote').innerHTML =
    '<strong>📊 Note:</strong> ' + (d.note || '');

  resultsEl.style.display = 'block';
}

// ===== RESET =====
function resetApp() {
  imageBase64 = null;

  cameraInput.value = '';
  galleryInput.value = '';
  previewImg.src = '';

  previewSection.style.display = 'none';
  resultsEl.style.display = 'none';
  errorCard.style.display = 'none';
  loadingEl.style.display = 'none';
  uploadZone.style.display = 'block';

  analyzeBtn.disabled = false;
  processingNote.style.display = 'none';

  window.scrollTo({ top: 0, behavior: 'smooth' });
}
