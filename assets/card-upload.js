/*
 * 슬라이드 카드 파일 올리기(관리자 화면 manage.js 와 홈페이지 편집 모드 site-cards-edit.js 가 함께 씁니다).
 * - 파일은 GitHub 저장소 media/cards/ 에 넣습니다(무료). GitHub Pages 가 1~2분 뒤 공개 주소로 내보냅니다.
 * - GitHub 열쇠(토큰)는 이 브라우저(localStorage)에만 보관하고 저장소·Firestore 에는 넣지 않습니다.
 * - 이미지는 긴 변 1600px 이하 webp 로 줄여서 올립니다(움직이는 gif 는 그대로).
 */
(function (g) {
  'use strict';
  var CR = g.ECHO_CARDS;
  var GH = { owner: 'jiyong11180902-hue', repo: 'echo-chamber', branch: 'main', key: 'echo.ghToken' };
  var LIMIT = { imageIn: 30 * 1024 * 1024, imageOut: 5 * 1024 * 1024, video: 50 * 1024 * 1024, edge: 1600 };

  function token() { try { return localStorage.getItem(GH.key) || ''; } catch (e) { return ''; } }
  function setToken(v) { try { if (v) localStorage.setItem(GH.key, v); else localStorage.removeItem(GH.key); return true; } catch (e) { return false; } }
  var tokenShapeOk = function (v) { return /^(github_pat_|ghp_)[A-Za-z0-9_]{20,255}$/.test(v || ''); };

  function gh(method, p, body) {
    var headers = { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (body) headers['Content-Type'] = 'application/json';
    return fetch('https://api.github.com/repos/' + GH.owner + '/' + GH.repo + p, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        if (!r.ok) { var e = new Error('github ' + r.status); e.status = r.status; throw e; }
        return r.status === 204 ? null : r.json();
      });
  }

  function errorText(err) {
    var st = err && err.status;
    if (err && err.local) return err.local;
    return st === 401 ? '열쇠가 맞지 않거나 기간이 끝났습니다. 새 열쇠를 발급해 관리자 페이지에 붙여 넣어 주세요.'
      : st === 403 || st === 404 ? '이 열쇠로는 홈페이지 저장소에 파일을 올릴 수 없습니다. 열쇠 권한(Contents: Read and write, 저장소 echo-chamber)을 확인해 주세요.'
        : st === 409 || st === 422 ? '같은 이름의 파일이 이미 있거나 파일이 너무 큽니다. 다시 올려 주세요.'
          : st ? '업로드 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'
            : '파일을 처리하지 못했습니다. 다른 파일로 다시 시도해 주세요.';
  }

  var localErr = function (text) { var e = new Error(text); e.local = text; return e; };
  var newId = function (area) { return area + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); };

  function shrinkImage(file) {
    if (file.type === 'image/gif') return Promise.resolve({ blob: file, ext: 'gif' });
    return createImageBitmap(file).then(function (bmp) {
      var k = Math.min(1, LIMIT.edge / Math.max(bmp.width, bmp.height));
      var cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      if (bmp.close) bmp.close();
      return new Promise(function (res) { cv.toBlob(res, 'image/webp', 0.85); });
    }).then(function (blob) {
      if (!blob) throw localErr('이미지를 줄이지 못했습니다. 다른 이미지로 올려 주세요.');
      return { blob: blob, ext: blob.type === 'image/webp' ? 'webp' : 'png' };
    });
  }

  function toBase64(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf), bin = '';
      for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    });
  }

  // 파일 검사 → (이미지면 줄이기) → 저장소에 올리기. 결과: { id, path, kind, preview }
  function upload(area, file) {
    var isVideo = /^video\/(mp4|webm)$/.test(file.type);
    var isImage = /^image\/(webp|jpeg|png|gif)$/.test(file.type);
    if (!token()) return Promise.reject(localErr('파일을 올리려면 관리자 페이지 "슬라이드 카드" 탭에서 업로드 열쇠를 먼저 넣어 주세요.'));
    if (!isVideo && !isImage) return Promise.reject(localErr('이미지(jpg·png·webp·gif) 또는 동영상(mp4·webm) 파일만 올릴 수 있습니다.'));
    if (isVideo && file.size > LIMIT.video) return Promise.reject(localErr('동영상은 50MB 이하만 올릴 수 있습니다. 길이를 줄이거나 화질을 낮춰 다시 올려 주세요.'));
    if (isImage && file.size > LIMIT.imageIn) return Promise.reject(localErr('이미지는 30MB 이하만 올릴 수 있습니다.'));
    var id = newId(area), out, path;
    return (isVideo ? Promise.resolve({ blob: file, ext: file.type === 'video/webm' ? 'webm' : 'mp4' }) : shrinkImage(file))
      .then(function (o) {
        out = o;
        if (!isVideo && out.blob.size > LIMIT.imageOut) throw localErr('이미지를 줄여도 5MB가 넘습니다. 더 작은 이미지로 올려 주세요.');
        path = CR.MEDIA_DIR + id + '.' + out.ext;
        return toBase64(out.blob);
      })
      .then(function (content) { return gh('PUT', '/contents/' + path, { message: '슬라이드 카드 파일 추가 (' + path + ')', content: content, branch: GH.branch }); })
      .then(function () { return { id: id, path: path, kind: isVideo ? 'video' : 'image', preview: URL.createObjectURL(out.blob) }; });
  }

  // 저장소에서 파일을 지웁니다. 지우지 못한 경로 목록을 돌려줍니다(이미 없는 파일은 성공으로 봅니다).
  function remove(paths) {
    var failed = [];
    return paths.reduce(function (p, path) {
      return p.then(function () {
        return gh('GET', '/contents/' + path + '?ref=' + GH.branch)
          .then(function (meta) { return gh('DELETE', '/contents/' + path, { message: '슬라이드 카드 파일 삭제 (' + path + ')', sha: meta.sha, branch: GH.branch }); })
          .catch(function (err) { if (!err || err.status !== 404) failed.push(path); });
      });
    }, Promise.resolve()).then(function () { return failed; });
  }

  // 저장한 목록에서 빠진 "직접 올린 파일"을 찾습니다.
  function unusedMedia(before, data) {
    var used = {};
    (data.hero || []).concat(data.scene || []).forEach(function (c) { if (CR.MEDIA_PATH.test(c.src || '')) used[c.src] = 1; });
    return before.filter(function (p, i) { return !used[p] && before.indexOf(p) === i; });
  }

  g.ECHO_UPLOAD = {
    GH: GH, LIMIT: LIMIT, token: token, setToken: setToken, tokenShapeOk: tokenShapeOk, check: function () { return gh('GET', ''); },
    errorText: errorText, newId: newId, upload: upload, remove: remove, unusedMedia: unusedMedia
  };
})(window);
