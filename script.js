const IMGBB_API_KEY = "694d5f30e50662673f2e8ab43a22d193";

// Permanent Live Website URL
const LIVE_WEBSITE_URL = window.location.href.startsWith('http')
    ? `${window.location.origin}${window.location.pathname}`
    : "https://harmonious-platypus-f0491a.netlify.app/";

let indexedPhotos = [];
let matchedPhotos = [];
let modelsReady = false;
let camStream = null;
let currentUser = null;
let currentEventId = 'FF-' + Math.floor(1000 + Math.random() * 9000);

const MODEL_URI = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';

// Initialize on Page Load
window.addEventListener('DOMContentLoaded', async () => {
    checkSavedSession();
    generateWebsiteAccessQR();

    const urlBar = document.getElementById('previewUrlBar');
    if (urlBar) urlBar.innerText = `harmonious-platypus-f0491a.netlify.app / #${currentEventId}`;

    const status = document.getElementById('statusText');
    if (!status) return;

    try {
        status.innerText = "Face recognition models load ho rahe hain (2-3 sec)...";
        await Promise.all([
            faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URI),
            faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URI),
            faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URI)
        ]);
        modelsReady = true;
        status.innerHTML = currentUser
            ? `<span style="color:#10b981;">System Ready! Event Photos upload karein.</span>`
            : `<span style="color:#10b981;">System Ready! Pehle Login karke Event Photos upload karein.</span>`;
    } catch (e) {
        status.innerHTML = `<span style="color:#ef4444;">Internet connection check karein (Face models load nahi ho paye).</span>`;
        console.error(e);
    }
});

// ================= WEBSITE QR CODE GENERATOR =================
function generateWebsiteAccessQR() {
    const qrContainer = document.getElementById('websiteQrCanvas');
    const urlText = document.getElementById('websiteQrUrlText');
    if (!qrContainer) return;

    qrContainer.innerHTML = '';
    if (urlText) urlText.innerText = LIVE_WEBSITE_URL;

    new QRCode(qrContainer, {
        text: LIVE_WEBSITE_URL,
        width: 96,
        height: 96,
        colorDark: "#0f172a",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.M
    });
}

function downloadWebsiteQR() {
    const canvas = document.querySelector('#websiteQrCanvas canvas');
    const img = document.querySelector('#websiteQrCanvas img');
    const dataUrl = canvas ? canvas.toDataURL('image/png') : (img ? img.src : null);
    if (!dataUrl) return;

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'FaceFinder_Website_QR.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

function copyWebsiteLink() {
    navigator.clipboard.writeText(LIVE_WEBSITE_URL);
    alert("Website link copied:\n" + LIVE_WEBSITE_URL);
}

// ================= SESSION, PROFILE DROPDOWN & AUTH REDIRECT =================
function checkSavedSession() {
    const saved = localStorage.getItem('facefinder_active_user');
    if (saved) {
        currentUser = JSON.parse(saved);
    }
    updateAuthUI();
}

function updateAuthUI() {
    const btnLogin = document.getElementById('btnOpenLogin');
    const profileBox = document.getElementById('userProfileBox');
    const nameLabel = document.getElementById('displayUserName');
    const emailLabel = document.getElementById('displayUserEmail');
    const hintText = document.getElementById('authHintText');

    if (!btnLogin || !profileBox) return;

    if (currentUser) {
        btnLogin.style.display = 'none';
        profileBox.style.display = 'inline-block';
        nameLabel.innerText = currentUser.name;
        if (emailLabel) emailLabel.innerText = currentUser.email;
        if (hintText) hintText.innerHTML = `<span style="color:#10b981;">Logged in as ${currentUser.name} (${currentUser.email})</span>`;
    } else {
        btnLogin.style.display = 'inline-flex';
        profileBox.style.display = 'none';
        if (hintText) hintText.innerText = 'Login required to upload photos & generate QR Pass';
    }
}

function toggleProfileMenu(e) {
    e.stopPropagation();
    const menu = document.getElementById('profileDropdownMenu');
    if (menu) menu.classList.toggle('open');
}

window.addEventListener('click', () => {
    const menu = document.getElementById('profileDropdownMenu');
    if (menu) menu.classList.remove('open');
});

function logoutUser() {
    currentUser = null;
    localStorage.removeItem('facefinder_active_user');
    if (camStream) {
        camStream.getTracks().forEach(t => t.stop());
        camStream = null;
    }
    updateAuthUI();
    window.location.href = 'login.html';
}

function handleProtectedAction(callback) {
    if (!currentUser) {
        window.location.href = 'login.html';
        return;
    }
    callback();
}

// ================= PHOTO UPLOAD, IMGBB & INDEXING =================
function triggerFolderUpload() {
    if (!modelsReady) {
        alert("Face detection models abhi load ho rahe hain, 2 second ruk kar dubara dabayein.");
        return;
    }
    document.getElementById('folderInput').click();
}

function triggerSelfieUpload() {
    if (!modelsReady) {
        alert("Face detection models abhi load ho rahe hain, 2 second ruk kar dubara dabayein.");
        return;
    }
    document.getElementById('selfieInput').click();
}

function updateThresholdLabel(val) {
    document.getElementById('threshLabel').innerText = val;
}

async function uploadToImgBB(file) {
    try {
        const formData = new FormData();
        formData.append("image", file);
        const res = await fetch(`https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`, {
            method: "POST",
            body: formData
        });
        const data = await res.json();
        return data.success ? data.data.url : null;
    } catch (e) {
        return null;
    }
}

async function handleBulkUpload(fileList) {
    const files = Array.from(fileList);
    if (!files.length) return;

    const status = document.getElementById('statusText');
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        status.innerHTML = `<span style="color:#3b82f6;">Scanning & Uploading ${i + 1} of ${files.length}: ${file.name}...</span>`;

        const localUrl = URL.createObjectURL(file);
        const img = await loadImg(localUrl);

        const detections = await faceapi
            .detectAllFaces(img, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
            .withFaceLandmarks()
            .withFaceDescriptors();

        const cloudUrl = await uploadToImgBB(file);

        indexedPhotos.push({
            file: file,
            name: file.name,
            url: localUrl,
            cloudUrl: cloudUrl || localUrl,
            descriptors: detections.map(d => d.descriptor)
        });

        document.getElementById('totalIndexed').innerText = indexedPhotos.length;
        document.getElementById('heroCount').innerText = indexedPhotos.length;

        if (i % 2 === 0 || i === files.length - 1) {
            renderGallery(indexedPhotos, false);
            await new Promise(r => setTimeout(r, 10));
        }
    }

    generateRealQRCode('UPLOADED', indexedPhotos.length);
    status.innerHTML = `<span style="color:#10b981;">${indexedPhotos.length} photos indexed & Event QR Code generated!</span>`;
}

function loadImg(url) {
    return new Promise(res => {
        const img = new Image();
        img.src = url;
        img.onload = () => res(img);
    });
}

// ================= CAMERA & FACE SCAN =================
async function startWebcam() {
    if (camStream) return;
    try {
        camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        document.getElementById('webcamVideo').srcObject = camStream;
    } catch (e) {
        alert("Camera blocked hai (file:/// par Chrome camera block karta hai). Neeche 'Or Upload 1 Selfie Photo' button use karein.");
    }
}

async function scanFromWebcam() {
    if (!indexedPhotos.length) return alert("Pehle event photos upload karein!");
    const video = document.getElementById('webcamVideo');
    if (!video.videoWidth) {
        await startWebcam();
        return;
    }
    const status = document.getElementById('statusText');
    status.innerText = "Detecting your face...";

    const det = await faceapi.detectSingleFace(video).withFaceLandmarks().withFaceDescriptor();
    if (!det) {
        status.innerHTML = `<span style="color:#f59e0b;">Chehra clear nahi dikha. Lighting check karein.</span>`;
        return;
    }
    runFaceMatch(det.descriptor);
}

async function scanFromSelfie(file) {
    if (!file) return;
    if (!indexedPhotos.length) return alert("Pehle event photos upload karein!");

    const status = document.getElementById('statusText');
    status.innerText = "Scanning selfie...";

    const url = URL.createObjectURL(file);
    const img = await loadImg(url);
    const det = await faceapi.detectSingleFace(img).withFaceLandmarks().withFaceDescriptor();
    URL.revokeObjectURL(url);

    if (!det) {
        status.innerHTML = `<span style="color:#f59e0b;">Selfie mein chehra nahi mila. Clear photo dein.</span>`;
        return;
    }
    runFaceMatch(det.descriptor);
}

function runFaceMatch(targetDesc) {
    const threshold = parseFloat(document.getElementById('thresholdSlider').value);
    matchedPhotos = [];

    for (const item of indexedPhotos) {
        if (!item.descriptors.length) continue;
        let minDist = 1.0;
        for (const d of item.descriptors) {
            const dist = faceapi.euclideanDistance(targetDesc, d);
            if (dist < minDist) minDist = dist;
        }
        if (minDist <= threshold) {
            matchedPhotos.push({
                ...item,
                score: Math.round((1 - minDist) * 100),
                dist: minDist
            });
        }
    }

    matchedPhotos.sort((a, b) => a.dist - b.dist);
    renderGallery(matchedPhotos, true);
    generateRealQRCode('MATCHED', matchedPhotos.length);

    const status = document.getElementById('statusText');
    document.getElementById('previewMatchText').innerText = `${matchedPhotos.length} Photos Matched!`;
    if (matchedPhotos.length) {
        status.innerHTML = `<span style="color:#10b981;">${matchedPhotos.length} photos matched! Personal QR Pass & ZIP ready.</span>`;
    } else {
        status.innerHTML = `<span style="color:#f59e0b;">Koi match nahi mila. Slider ko 0.58 par karke dubara scan karein.</span>`;
    }
}

// ================= EVENT / MATCHED QR CODE GENERATOR =================
function generateRealQRCode(stage, count) {
    const qrCard = document.getElementById('qrPassContainer');
    const qrDiv = document.getElementById('qrcodeCanvas');
    const badgeTitle = document.getElementById('qrBadgeTitle');
    const mainStat = document.getElementById('qrMainStat');
    const ownerText = document.getElementById('qrOwnerText');

    qrCard.style.display = 'flex';
    qrDiv.innerHTML = '';

    const userName = currentUser ? currentUser.name : 'Guest';
    const listToShare = stage === 'MATCHED' ? matchedPhotos : indexedPhotos;

    let qrPayload = window.location.href.startsWith('http')
        ? `${window.location.origin}${window.location.pathname}?event=${currentEventId}`
        : (listToShare[0] && listToShare[0].cloudUrl && listToShare[0].cloudUrl.startsWith('http')
            ? listToShare[0].cloudUrl
            : `${LIVE_WEBSITE_URL}?event=${currentEventId}`);

    new QRCode(qrDiv, {
        text: qrPayload,
        width: 110,
        height: 110,
        colorDark: "#0f172a",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.L
    });

    if (stage === 'UPLOADED') {
        badgeTitle.innerText = 'EVENT GALLERY QR';
        badgeTitle.style.color = '#2563eb';
        mainStat.innerText = `${count} Photos Indexed`;
    } else {
        badgeTitle.innerText = 'VERIFIED FACE QR PASS';
        badgeTitle.style.color = '#059669';
        mainStat.innerText = `${count} Matched Photos`;
    }
    ownerText.innerText = `ID: #${currentEventId} • ${userName}`;
}

function downloadQRImage() {
    const canvas = document.querySelector('#qrcodeCanvas canvas');
    const img = document.querySelector('#qrcodeCanvas img');
    const dataUrl = canvas ? canvas.toDataURL('image/png') : (img ? img.src : null);
    if (!dataUrl) return;

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `FaceFinder_QR_${currentEventId}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

// ================= GALLERY & ZIP DOWNLOAD =================
function renderGallery(list, isMatchMode) {
    const grid = document.getElementById('resultsGrid');
    const title = document.getElementById('galleryTitle');
    const btnZip = document.getElementById('btnDownloadZip');
    const btnAll = document.getElementById('btnShowAll');

    title.innerText = isMatchMode ? `Your Matched Photos (${list.length})` : `Uploaded Photos (${list.length})`;
    btnZip.style.display = (isMatchMode && list.length > 0) ? 'inline-flex' : 'none';
    btnAll.style.display = isMatchMode ? 'inline-flex' : 'none';

    grid.innerHTML = '';
    if (!list.length) {
        grid.innerHTML = `<div class="empty-msg">No photos to display.</div>`;
        return;
    }

    list.slice(0, 150).forEach(p => {
        const card = document.createElement('div');
        card.className = 'photo-card';
        card.innerHTML = `
            ${isMatchMode ? `<span class="score-tag">${p.score}% Match</span>` : ''}
            <span class="face-tag">Faces: ${p.descriptors.length}</span>
            <img src="${p.url}" loading="lazy">
            <div class="photo-meta">
                <span class="photo-name">${p.name}</span>
                <a href="${p.url}" download="${p.name}" class="btn btn-success btn-xs">Save</a>
            </div>
        `;
        grid.appendChild(card);
    });
}

async function downloadMatchedAsZip() {
    if (!matchedPhotos.length) return;
    const btn = document.getElementById('btnDownloadZip');
    btn.innerText = 'Creating ZIP...';
    btn.disabled = true;

    const zip = new JSZip();
    matchedPhotos.forEach(item => {
        zip.file(item.name, item.file);
    });

    const blob = await zip.generateAsync({ type: 'blob' });
    const zipUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = zipUrl;
    a.download = `FaceFinder_${currentEventId}_${matchedPhotos.length}_Photos.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(zipUrl);

    btn.innerText = 'Download All as ZIP';
    btn.disabled = false;
}

function resetWorkspace() {
    indexedPhotos.forEach(p => URL.revokeObjectURL(p.url));
    indexedPhotos = [];
    matchedPhotos = [];
    document.getElementById('totalIndexed').innerText = '0';
    document.getElementById('heroCount').innerText = '0';
    document.getElementById('qrPassContainer').style.display = 'none';
    renderGallery([], false);
}