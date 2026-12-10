(function () {
  var STORAGE_KEY = 'admin_password';

  function $(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Only http(s) links are rendered as anchors, so admin lists never link to javascript: or data: URLs.
  function safeUrl(u) {
    return /^https?:\/\//i.test(String(u || '')) ? String(u) : '';
  }

  function fmtDate(v) {
    var d = new Date(Number(v));
    return isNaN(d.getTime()) ? 'n/a' : d.toLocaleDateString();
  }

  // ---- Password (kept for this tab only) --------------------------------
  function getPassword() {
    try { return sessionStorage.getItem(STORAGE_KEY) || ''; } catch (e) { return ''; }
  }
  function setPassword(pw) {
    try { sessionStorage.setItem(STORAGE_KEY, pw); } catch (e) { /* ignore */ }
  }
  function clearPassword() {
    try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  }

  function authedFetch(url, opts) {
    opts = opts || {};
    opts.headers = Object.assign({}, opts.headers, { 'X-Admin-Password': getPassword() });
    return fetch(url, opts);
  }

  // Resolves to { ok, status, data } and never rejects on a bad JSON body.
  function fetchJson(url, opts) {
    return authedFetch(url, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data };
      });
    });
  }

  // ---- Feedback helpers ---------------------------------------------------
  function toast(message, isError) {
    var box = $('toasts');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast' + (isError ? ' err' : '');
    el.textContent = message;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, isError ? 6000 : 3500);
  }

  function setBusy(btn, busy) {
    if (btn) btn.disabled = !!busy;
  }

  function showListError(listEl, message, retry) {
    listEl.innerHTML = '<p class="empty-note">' + escapeHtml(message) + ' <button type="button" class="btn-quiet" data-retry>Try again</button></p>';
    var b = listEl.querySelector('[data-retry]');
    if (b) b.addEventListener('click', retry);
  }

  function setCount(id, n) {
    var el = $(id);
    if (el) el.textContent = String(n);
  }

  // ---- Overview strip -------------------------------------------------------
  var stats = { posts: 0, leads: 0, pendingStudents: 0, pendingProjects: 0, pendingReviews: 0 };

  function renderStats() {
    setCount('statPosts', stats.posts);
    setCount('statLeads', stats.leads);
    setCount('statStudents', stats.pendingStudents);
    setCount('statProjects', stats.pendingProjects);
    setCount('statReviews', stats.pendingReviews);
    document.querySelectorAll('.stat[data-key]').forEach(function (el) {
      el.classList.toggle('attn', stats[el.dataset.key] > 0);
    });
    var waiting = stats.pendingStudents + stats.pendingProjects + stats.pendingReviews;
    var summary = $('statsSummary');
    if (!summary) return;
    summary.classList.toggle('waiting', waiting > 0);
    summary.textContent = waiting
      ? waiting + ' item' + (waiting === 1 ? '' : 's') + ' waiting for your approval.'
      : 'All caught up. Nothing is waiting for approval.';
  }

  function countPending(list) {
    return list.filter(function (x) { return (x.status || 'pending') === 'pending'; }).length;
  }

  // Styled confirm dialog. Falls back to window.confirm where <dialog> is missing.
  var dialog = $('confirmDialog');
  function confirmAction(opts) {
    return new Promise(function (resolve) {
      if (!dialog || typeof dialog.showModal !== 'function') {
        resolve(window.confirm(opts.message));
        return;
      }
      $('confirmTitle').textContent = opts.title || 'Are you sure?';
      $('confirmMessage').textContent = opts.message || '';
      var ok = $('confirmOk');
      ok.textContent = opts.confirmText || 'Confirm';
      ok.classList.toggle('neutral', !opts.danger);
      dialog.returnValue = '';
      dialog.addEventListener('close', function () {
        resolve(dialog.returnValue === 'ok');
      }, { once: true });
      dialog.showModal();
      $('confirmCancel').focus();
    });
  }

  // ---- Login --------------------------------------------------------------
  var loginGate = $('loginGate');
  var dashboard = $('dashboard');
  var loginStatus = $('loginStatus');

  function showDashboard() {
    loginGate.style.display = 'none';
    dashboard.classList.add('visible');
    $('logoutBtn').hidden = false;
    loadPosts();
    loadLeads();
    loadStudents();
    loadCourses();
    loadCertificates();
    loadAdminProjects();
    loadReviews();
    showPanel(panelFromHash());
  }

  var PANELS = ['posts', 'estimates', 'courses', 'students', 'projects', 'reviews', 'certificates'];

  function panelFromHash() {
    var h = (location.hash || '').replace('#', '');
    return PANELS.indexOf(h) !== -1 ? h : 'students';
  }

  // Show one section at a time. The overview stays on top; the nav and overview tiles pick the section.
  function showPanel(name) {
    document.querySelectorAll('[data-panel]').forEach(function (el) {
      el.hidden = el.getAttribute('data-panel') !== name;
    });
    document.querySelectorAll('.admin-nav a').forEach(function (a) {
      if (a.getAttribute('href') === '#' + name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  window.addEventListener('hashchange', function () {
    if (dashboard.classList.contains('visible')) {
      showPanel(panelFromHash());
      window.scrollTo({ top: 0 });
    }
  });

  function tryUnlock(pw) {
    var btn = $('unlockBtn');
    setPassword(pw);
    loginStatus.style.color = '';
    loginStatus.textContent = 'Checking...';
    setBusy(btn, true);
    authedFetch('/api/estimate')
      .then(function (res) {
        if (res.status === 401) {
          clearPassword();
          loginStatus.style.color = '#ef4444';
          loginStatus.textContent = 'Wrong password.';
          return;
        }
        if (!res.ok) {
          loginStatus.style.color = '#ef4444';
          loginStatus.textContent = 'Something went wrong. Try again.';
          return;
        }
        showDashboard();
      })
      .catch(function () {
        loginStatus.style.color = '#ef4444';
        loginStatus.textContent = 'Could not reach the server.';
      })
      .finally(function () { setBusy(btn, false); });
  }

  $('unlockBtn').addEventListener('click', function () {
    var pw = $('adminPassword').value;
    if (!pw) return;
    tryUnlock(pw);
  });
  $('adminPassword').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') $('unlockBtn').click();
  });
  $('logoutBtn').addEventListener('click', function () {
    clearPassword();
    location.reload();
  });

  // If a password is already stashed in this tab's session, skip the gate.
  if (getPassword()) tryUnlock(getPassword());

  // ---- Cover image auto-generation ---------------------------------------
  var coverInput = $('postCoverInput');
  var coverPreview = $('postCoverPreview');
  var _autoGenCover = ''; // last auto-generated URL, so manual edits are never overwritten

  function buildCoverUrl(title, category, slug) {
    if (!title) return '';
    var p = new URLSearchParams({ title: title, category: category || 'Blog', slug: slug || '' });
    return '/api/cover?' + p.toString();
  }

  function updateCoverPreview() {
    var url = coverInput.value.trim();
    if (!coverPreview) return;
    if (url) {
      coverPreview.src = url;
      coverPreview.hidden = false;
    } else {
      coverPreview.hidden = true;
    }
  }

  function syncCover() {
    var title = ($('postTitleInput').value || '').trim();
    var category = ($('postCategoryInput').value || '').trim();
    var current = coverInput.value.trim();
    if (!current || current === _autoGenCover) {
      _autoGenCover = buildCoverUrl(title, category, '');
      coverInput.value = _autoGenCover;
      updateCoverPreview();
    }
  }

  $('postTitleInput').addEventListener('input', syncCover);
  $('postCategoryInput').addEventListener('input', syncCover);
  coverInput.addEventListener('input', updateCoverPreview);

  // ---- New post form -------------------------------------------------------
  $('newPostForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var statusEl = $('postStatus');
    var btn = $('postSubmitBtn');
    var payload = {
      title: $('postTitleInput').value.trim(),
      category: $('postCategoryInput').value.trim() || 'General',
      excerpt: $('postExcerptInput').value.trim(),
      coverImage: $('postCoverInput').value.trim(),
      content: $('postContentInput').value.trim(),
    };
    if (!payload.title || !payload.content) {
      statusEl.style.color = '#ef4444';
      statusEl.textContent = 'Title and content are required.';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Publishing...';
    fetchJson('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (result) {
        if (result.ok) {
          statusEl.style.color = 'var(--brass)';
          statusEl.textContent = 'Published: ' + result.data.post.title;
          toast('Post published.');
          $('newPostForm').reset();
          _autoGenCover = '';
          if (coverPreview) coverPreview.hidden = true;
          loadPosts();
        } else {
          statusEl.style.color = '#ef4444';
          statusEl.textContent = result.data.error || 'Could not publish that post.';
        }
      })
      .catch(function () {
        statusEl.style.color = '#ef4444';
        statusEl.textContent = 'Could not reach the server.';
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = 'Publish post';
      });
  });

  // ---- Posts list ----------------------------------------------------------
  var postsListEl = $('postsList');

  function loadPosts() {
    fetchJson('/api/posts')
      .then(function (r) {
        if (!r.ok) throw new Error('posts');
        var posts = r.data.posts || [];
        setCount('postCount', posts.length);
        stats.posts = posts.length;
        renderStats();
        if (!posts.length) {
          postsListEl.innerHTML = '<p class="empty-note">No posts published through this panel yet.</p>';
          return;
        }
        postsListEl.innerHTML = posts.map(function (p) {
          return (
            '<div class="item">' +
              '<div class="item-main"><h4>' + escapeHtml(p.title) + '</h4><p>' + escapeHtml(p.category) + ' &middot; ' + fmtDate(p.createdAt) + '</p></div>' +
              '<div class="item-actions"><button type="button" class="act act-danger" data-act="delete-post" data-slug="' + escapeHtml(p.slug) + '" data-title="' + escapeHtml(p.title) + '">Delete</button></div>' +
            '</div>'
          );
        }).join('');
      })
      .catch(function () { showListError(postsListEl, 'Could not load posts.', loadPosts); });
  }

  postsListEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act="delete-post"]');
    if (!btn) return;
    confirmAction({
      title: 'Delete this post?',
      message: '"' + btn.dataset.title + '" will be removed permanently. This cannot be undone.',
      confirmText: 'Delete post',
      danger: true,
    }).then(function (ok) {
      if (!ok) return;
      setBusy(btn, true);
      authedFetch('/api/posts/' + encodeURIComponent(btn.dataset.slug), { method: 'DELETE' })
        .then(function (res) {
          if (res.ok) { toast('Post deleted.'); loadPosts(); return; }
          setBusy(btn, false);
          toast('Could not delete that post.', true);
        })
        .catch(function () { setBusy(btn, false); toast('Could not reach the server.', true); });
    });
  });

  // ---- Estimate requests --------------------------------------------------
  var leadsListEl = $('leadsList');

  function loadLeads() {
    fetchJson('/api/estimate')
      .then(function (r) {
        if (!r.ok) throw new Error('leads');
        var leads = r.data.estimates || [];
        setCount('leadCount', leads.length);
        stats.leads = leads.length;
        renderStats();
        if (!leads.length) {
          leadsListEl.innerHTML = '<p class="empty-note">No estimate requests yet.</p>';
          return;
        }
        leadsListEl.innerHTML = leads.map(function (l) {
          var range = (l.estimateLow && l.estimateHigh) ? ('$' + l.estimateLow + '-$' + l.estimateHigh) : 'n/a';
          var who = l.name || l.email || 'Anonymous';
          return (
            '<div class="item">' +
              '<div class="item-main"><h4>' + escapeHtml(who) + '</h4>' +
              '<p>' + escapeHtml(l.projectType) + ' &middot; ' + escapeHtml(l.pages || '?') + ' pages &middot; ' + escapeHtml(range) + '</p>' +
              (l.addons && l.addons.length ? '<p class="item-note">Add-ons: ' + escapeHtml(l.addons.join(', ')) + '</p>' : '') +
              (l.email ? '<p>' + escapeHtml(l.email) + '</p>' : '') +
              '</div>' +
              '<div class="item-side"><p class="item-note">' + fmtDate(l.createdAt) + '</p></div>' +
            '</div>'
          );
        }).join('');
      })
      .catch(function () { showListError(leadsListEl, 'Could not load estimate requests.', loadLeads); });
  }

  // ---- Student accounts ---------------------------------------------------
  var studentsListEl = $('studentsList');
  var students = [];
  var studentFilter = 'all';
  var studentQuery = '';
  var studentSemester = '';
  var studentSessionYear = '';
  var studentSessionTerm = '';
  var studentSection = '';
  var studentClass = '';
  var studentShift = '';
  var studentCourse = '';

  function capitalise(s) {
    s = String(s || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // Students sort by semester, then section, then roll number (numeric-aware).
  function compareRoll(a, b) {
    var sa = Number(a.semester) || 99, sb = Number(b.semester) || 99;
    if (sa !== sb) return sa - sb;
    var ca = String(a.section || 'zz'), cb = String(b.section || 'zz');
    if (ca !== cb) return ca.localeCompare(cb, undefined, { numeric: true });
    return String(a.studentId || 'zz').localeCompare(String(b.studentId || 'zz'), undefined, { numeric: true });
  }

  function groupLabel(s) {
    var cls = s.className || 'No class';
    var sem = s.semester ? 'Semester ' + s.semester : 'No semester';
    var sec = s.section ? 'Section ' + s.section : 'No section';
    var shift = s.shift ? capitalise(s.shift) + ' shift' : 'No shift';
    return [cls, sem, sec, shift].join(' / ');
  }

  // Fill the semester and section dropdowns from the values actually present.
  function populateStudentFilters() {
    var sems = {}, secs = {};
    students.forEach(function (s) {
      if (s.semester) sems[s.semester] = true;
      if (s.section) secs[s.section] = true;
    });
    var courseSel = $('studentCourse'), keepCourse = studentCourse;
    var coursesSeen = {};
    students.forEach(function (s) {
      if (!s.subjectName) return;
      coursesSeen[[s.subjectName, s.className, s.shift].join('|')] =
        s.subjectName + ' | ' + (s.className || '') + ' | ' + capitalise(s.shift || '') + ' shift';
    });
    var courseKeys = Object.keys(coursesSeen).sort(function (a, b) { return coursesSeen[a].localeCompare(coursesSeen[b]); });
    courseSel.innerHTML = '<option value="">All courses</option>' + courseKeys
      .map(function (k) { return '<option value="' + escapeHtml(k) + '">' + escapeHtml(coursesSeen[k]) + '</option>'; }).join('');
    courseSel.value = keepCourse;

    var clsSel = $('studentClass'), keepCls = studentClass;
    var clss = {};
    students.forEach(function (s) { if (s.className) clss[s.className] = true; });
    clsSel.innerHTML = '<option value="">All classes</option>' + Object.keys(clss).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); })
      .map(function (v) { return '<option value="' + escapeHtml(v) + '">' + escapeHtml(v) + '</option>'; }).join('');
    clsSel.value = keepCls;

    var semSel = $('studentSemester'), secSel = $('studentSection');
    var keepSem = studentSemester, keepSec = studentSection;
    semSel.innerHTML = '<option value="">All semesters</option>' + Object.keys(sems).sort(function (a, b) { return a - b; })
      .map(function (v) { return '<option value="' + escapeHtml(v) + '">Semester ' + escapeHtml(v) + '</option>'; }).join('');
    secSel.innerHTML = '<option value="">All sections</option>' + Object.keys(secs).sort()
      .map(function (v) { return '<option value="' + escapeHtml(v) + '">Section ' + escapeHtml(v) + '</option>'; }).join('');
    semSel.value = keepSem;
    secSel.value = keepSec;
  }

  function updateStudentCounts() {
    var counts = { all: students.length, pending: 0, approved: 0, rejected: 0 };
    students.forEach(function (s) { if (counts[s.status] !== undefined) counts[s.status]++; });
    document.querySelectorAll('#studentFilters [data-count]').forEach(function (el) {
      el.textContent = String(counts[el.dataset.count] || 0);
    });
    setCount('studentCount', students.length);
    stats.pendingStudents = counts.pending;
    renderStats();
  }

  function renderStudents() {
    var q = studentQuery.trim().toLowerCase();
    if (!students.length) {
      studentsListEl.innerHTML = '<p class="empty-note">No student registrations yet.</p>';
      return;
    }
    var list = students.filter(function (s) {
      if (studentCourse && [s.subjectName, s.className, s.shift].join('|') !== studentCourse) return false;
      if (studentClass && s.className !== studentClass) return false;
      if (studentShift && s.shift !== studentShift) return false;
      var sess = String(s.session || 'Fall 2026');
      if (studentSessionYear && sess.indexOf(studentSessionYear) === -1) return false;
      if (studentSessionTerm && sess.indexOf(studentSessionTerm) !== 0) return false;
      if (studentSemester && String(s.semester) !== studentSemester) return false;
      if (studentSection && String(s.section) !== studentSection) return false;
      if (studentFilter !== 'all' && s.status !== studentFilter) return false;
      if (!q) return true;
      return (String(s.name || '') + ' ' + String(s.email || '')).toLowerCase().indexOf(q) !== -1;
    });
    if (!list.length) {
      studentsListEl.innerHTML = '<p class="empty-note">No accounts match this view.</p>';
      return;
    }
    list.sort(compareRoll);
    visibleStudentIds = list.map(function (s) { return s.id; });
    var rowHtml = function (s) {
      var id = escapeHtml(s.id);
      var email = escapeHtml(s.email);
      var gh = safeUrl(s.github);
      var meta = email + (gh ? ' &middot; <a href="' + escapeHtml(gh) + '" target="_blank" rel="noopener">GitHub</a>' : '');
      var actions = '';
      if (s.status !== 'approved') actions += '<button type="button" class="act act-approve" data-act="approve" data-id="' + id + '">Approve</button>';
      if (s.status !== 'rejected') actions += '<button type="button" class="act act-reject" data-act="reject" data-id="' + id + '">' + (s.status === 'approved' ? 'Revoke' : 'Reject') + '</button>';
      if (s.hasIdCard) actions += '<button type="button" class="act" data-act="view-id" data-id="' + id + '" data-name="' + escapeHtml(s.name) + '">ID card</button>';
      actions += '<button type="button" class="act act-danger" data-act="delete-student" data-id="' + id + '" data-name="' + escapeHtml(s.name) + '" data-email="' + email + '">Delete</button>';
      return (
        '<div class="item">' +
          '<label class="row-select"><input type="checkbox" class="row-check" data-id="' + id + '"' + (selectedStudents[s.id] ? ' checked' : '') + ' aria-label="Select ' + escapeHtml(s.name) + '"></label>' +
          '<img class="avatar" data-photo-id="' + id + '"' + (s.hasPhoto ? '' : ' hidden') + ' alt="">' +
          '<div class="item-main">' +
            '<h4>' + escapeHtml(s.name) + '</h4>' +
            '<p>' + meta + (s.createdAt ? ' &middot; joined ' + fmtDate(s.createdAt) : '') + '</p>' +
            (function () {
              var academic = [
                s.studentId ? 'Roll no. ' + s.studentId : '',
                'Session ' + (s.session || 'Fall 2026'),
                s.semester ? 'Semester ' + s.semester : '',
                s.className || '',
                s.shift ? capitalise(s.shift) + ' shift' : '',
                s.section ? 'Section ' + s.section : '',
                s.subjectName ? 'Subject: ' + s.subjectName : '',
              ].filter(Boolean);
              return academic.length ? '<p class="item-note" style="margin-top:4px">' + escapeHtml(academic.join(' / ')) + '</p>' : '';
            })() +
            (s.bio ? '<p class="item-note" style="margin-top:6px">' + escapeHtml(s.bio) + '</p>' : '') +
          '</div>' +
          '<div class="item-side">' +
            '<span class="pill pill-' + escapeHtml(s.status) + '">' + escapeHtml(s.status) + '</span>' +
            '<div class="item-actions">' + actions + '</div>' +
          '</div>' +
        '</div>'
      );
    };

    // Group rows under a heading per semester and section, each with its count.
    var counts = {};
    list.forEach(function (s) { var g = groupLabel(s); counts[g] = (counts[g] || 0) + 1; });
    var html = '', lastGroup = null;
    list.forEach(function (s) {
      var g = groupLabel(s);
      if (g !== lastGroup) {
        html += '<div class="group-head"><span>' + escapeHtml(g) + '</span><span class="count">' + counts[g] + '</span></div>';
        lastGroup = g;
      }
      html += rowHtml(s);
    });
    studentsListEl.innerHTML = html;
    updateBulkBar();
    loadAvatars();
  }

  function loadStudents() {
    fetchJson('/api/students')
      .then(function (r) {
        if (!r.ok) throw new Error('students');
        students = r.data.students || [];
        updateStudentCounts();
        populateStudentFilters();
        renderInsights();
        renderStudents();
      })
      .catch(function () { showListError(studentsListEl, 'Could not load student accounts.', loadStudents); });
  }

  $('studentFilters').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-filter]');
    if (!btn) return;
    studentFilter = btn.dataset.filter;
    document.querySelectorAll('#studentFilters button').forEach(function (b) {
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
    });
    renderStudents();
  });

  $('selectAllVisible').addEventListener('change', function (e) {
    visibleStudentIds.forEach(function (id) { selectedStudents[id] = e.target.checked; });
    renderStudents();
  });
  studentsListEl.addEventListener('change', function (e) {
    var cb = e.target.closest('input.row-check');
    if (!cb) return;
    selectedStudents[cb.dataset.id] = cb.checked;
    updateBulkBar();
  });
  $('bulkAssign').addEventListener('click', applyBulkCourse);
  $('bulkApprove').addEventListener('click', function () { applyBulk('approve'); });
  $('bulkReject').addEventListener('click', function () { applyBulk('reject'); });
  $('bulkClear').addEventListener('click', function () {
    selectedStudents = {};
    renderStudents();
  });

  $('studentClass').addEventListener('change', function (e) {
    studentClass = e.target.value;
    renderStudents();
  });
  $('studentShift').addEventListener('change', function (e) {
    studentShift = e.target.value;
    renderStudents();
  });
  $('studentSessionYear').addEventListener('input', function (e) {
    studentSessionYear = e.target.value.trim();
    renderStudents();
  });
  $('studentSessionTerm').addEventListener('change', function (e) {
    studentSessionTerm = e.target.value;
    renderStudents();
  });
  $('studentSemester').addEventListener('change', function (e) {
    studentSemester = e.target.value;
    renderStudents();
  });
  $('studentSection').addEventListener('change', function (e) {
    studentSection = e.target.value;
    renderStudents();
  });

  $('studentSearch').addEventListener('input', function (e) {
    studentQuery = e.target.value;
    renderStudents();
  });

  // ---- Student photos and ID cards ---------------------------------------------
  // Images are fetched with the admin password, then shown from the returned data URL.
  function loadAvatars() {
    studentsListEl.querySelectorAll('img.avatar[data-photo-id]:not([hidden])').forEach(function (img) {
      if (img.dataset.loaded) return;
      img.dataset.loaded = '1';
      fetchJson('/api/students/' + encodeURIComponent(img.dataset.photoId) + '?file=photo')
        .then(function (r) {
          if (r.ok && r.data.data) img.src = r.data.data;
          else img.hidden = true;
        })
        .catch(function () { img.hidden = true; });
    });
  }

  function viewIdCard(btn) {
    btn.disabled = true;
    fetchJson('/api/students/' + encodeURIComponent(btn.dataset.id) + '?file=idcard')
      .then(function (r) {
        btn.disabled = false;
        if (!r.ok || !r.data.data) { toast('No ID card uploaded for this account.', true); return; }
        $('imageDialogTitle').textContent = 'ID card: ' + btn.dataset.name;
        $('imageDialogImg').src = r.data.data;
        $('imageDialog').showModal();
      })
      .catch(function () { btn.disabled = false; toast('Could not load the ID card.', true); });
  }

  // ---- Courses ----------------------------------------------------------------
  var coursesListEl = $('coursesList');
  var courses = [];
  var editingCourseId = null;

  function loadCourses() {
    fetchJson('/api/offerings')
      .then(function (r) {
        if (!r.ok) throw new Error('courses');
        courses = r.data.offerings || [];
        setCount('courseCount', courses.length);
        renderCourses();
        populateBulkCourse();
      })
      .catch(function () { showListError(coursesListEl, 'Could not load courses.', loadCourses); });
  }

  function renderCourses() {
    if (!courses.length) {
      coursesListEl.innerHTML = '<p class="empty-note">No courses yet. Add one above so students can choose it when they register.</p>';
      return;
    }
    coursesListEl.innerHTML = courses.map(function (c) {
      var id = escapeHtml(c.id);
      return (
        '<div class="item">' +
          '<div class="item-main">' +
            '<h4>' + escapeHtml(c.subject) + '</h4>' +
            '<p class="course-meta">' + escapeHtml(c.className) + ' &middot; Semester ' + escapeHtml(c.semester) + ' &middot; ' + escapeHtml(capitalise(c.shift)) + ' shift</p>' +
            '<p class="course-meta">Session: ' + escapeHtml(c.session || 'Not set') + '</p>' +
            '<p class="course-meta">Sections: ' + escapeHtml((c.sections || []).join(', ')) + '</p>' +
          '</div>' +
          '<div class="item-actions"><button type="button" class="act" data-act="edit-course" data-id="' + id + '">Edit</button><button type="button" class="act act-danger" data-act="delete-course" data-id="' + id + '" data-name="' + escapeHtml(c.subject + ' (' + c.className + ')') + '">Delete</button></div>' +
        '</div>'
      );
    }).join('');
  }

  $('courseForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var status = $('courseStatus');
    var btn = $('courseSubmitBtn');
    var payload = {
      subject: $('courseSubject').value.trim(),
      className: $('courseClass').value.trim(),
      shift: $('courseShift').value,
      semester: $('courseSemester').value,
      sections: $('courseSections').value,
      sessionTerm: $('courseSessionTerm').value,
      sessionYear: $('courseSessionYear').value.trim(),
    };
    btn.disabled = true;
    var editing = editingCourseId;
    fetchJson(editing ? '/api/offerings?id=' + encodeURIComponent(editing) : '/api/offerings', {
      method: editing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (r) {
        if (r.ok) {
          status.style.color = 'var(--brass)';
          status.textContent = editing ? 'Course updated.' : 'Course added.';
          toast(editing ? 'Course updated.' : 'Course added.');
          exitCourseEdit();
          loadCourses();
        } else {
          status.style.color = '#ef4444';
          status.textContent = r.data.error || 'Could not add the course.';
        }
      })
      .catch(function () {
        status.style.color = '#ef4444';
        status.textContent = 'Could not reach the server.';
      })
      .finally(function () { btn.disabled = false; });
  });

  // ---- Certificates -------------------------------------------------------
  function loadCertificates() {
    var list = $('certsList');
    fetchJson('/api/certificates')
      .then(function (r) {
        if (!r.ok) throw new Error('certificates');
        var items = r.data.certificates || [];
        setCount('certCount', items.length);
        if (!items.length) { list.innerHTML = '<p class="empty-note">No certificates created yet.</p>'; return; }
        list.innerHTML = items.map(function (c) {
          return '<div class="item">' +
            '<div class="item-main"><h4>' + escapeHtml(c.studentName) + '</h4><p>' + escapeHtml(c.course) + ' &middot; ' + escapeHtml(c.date) + ' &middot; ID ' + escapeHtml(c.id) + '</p></div>' +
            '<div class="item-actions"><a class="act" href="/api/certificates?id=' + encodeURIComponent(c.id) + '" target="_blank" rel="noopener">Open</a> ' +
            '<button type="button" class="act act-danger" data-cert-delete="' + escapeHtml(c.id) + '" data-name="' + escapeHtml(c.studentName) + '">Delete</button></div>' +
            '</div>';
        }).join('');
      })
      .catch(function () { list.innerHTML = '<p class="empty-note">Could not load certificates.</p>'; });
  }

  $('certsList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-cert-delete]');
    if (!btn) return;
    if (!confirm('Delete the certificate for ' + btn.dataset.name + '? Its link will stop working.')) return;
    btn.disabled = true;
    fetchJson('/api/certificates?id=' + encodeURIComponent(btn.dataset.certDelete), { method: 'DELETE' })
      .then(function (r) {
        if (r.ok) { toast('Certificate deleted.'); loadCertificates(); return; }
        btn.disabled = false;
        toast(r.data.error || 'Could not delete the certificate.', true);
      })
      .catch(function () { btn.disabled = false; toast('Could not reach the server.', true); });
  });

  $('certDate').value = new Date().toISOString().slice(0, 10);
  $('certForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var status = $('certStatus');
    var btn = $('certSubmitBtn');
    var payload = {
      studentName: $('certName').value.trim(),
      fatherName: $('certFather').value.trim(),
      course: $('certCourse').value.trim(),
      fromDate: $('certFromDate').value,
      issuer: $('certIssuer').value.trim(),
      sigColor: $('certSigColor').value,
      date: $('certDate').value,
    };
    btn.disabled = true;
    fetchJson('/api/certificates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (r) {
        if (r.ok) {
          status.style.color = 'var(--brass)';
          status.innerHTML = 'Certificate created. <a href="/api/certificates?id=' + encodeURIComponent(r.data.id) + '" target="_blank" rel="noopener">Open it</a> and choose Save as PDF.';
          $('certForm').reset();
          $('certIssuer').value = 'Shakir Hussain';
          $('certDate').value = new Date().toISOString().slice(0, 10);
          loadCertificates();
        } else {
          status.style.color = '#ef4444';
          status.textContent = r.data.error || 'Could not create the certificate.';
        }
      })
      .catch(function () {
        status.style.color = '#ef4444';
        status.textContent = 'Could not reach the server.';
      })
      .finally(function () { btn.disabled = false; });
  });

  function exitCourseEdit() {
    editingCourseId = null;
    $('courseForm').reset();
    $('courseSubmitBtn').textContent = 'Add course';
    $('courseCancelBtn').hidden = true;
  }

  $('courseCancelBtn').addEventListener('click', function () {
    exitCourseEdit();
    $('courseStatus').textContent = '';
  });

  coursesListEl.addEventListener('click', function (e) {
    var edit = e.target.closest('button[data-act="edit-course"]');
    if (!edit) return;
    var c = courses.filter(function (x) { return x.id === edit.dataset.id; })[0];
    if (!c) return;
    editingCourseId = c.id;
    $('courseSubject').value = c.subject || '';
    $('courseClass').value = c.className || '';
    $('courseShift').value = c.shift || '';
    $('courseSemester').value = String(c.semester || '');
    $('courseSections').value = (c.sections || []).join(', ');
    var sessionParts = String(c.session || '').split(' ');
    $('courseSessionTerm').value = sessionParts[0] || '';
    $('courseSessionYear').value = sessionParts[1] || '';
    $('courseSubmitBtn').textContent = 'Save changes';
    $('courseCancelBtn').hidden = false;
    $('courseStatus').textContent = '';
    $('courseSubject').focus();
    $('courseForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  coursesListEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act="delete-course"]');
    if (!btn) return;
    confirmAction({
      title: 'Delete this course?',
      message: btn.dataset.name + ' will be removed from the registration list. Students who already registered under it keep their details.',
      confirmText: 'Delete course',
      danger: true,
    }).then(function (ok) {
      if (!ok) return;
      setBusy(btn, true);
      authedFetch('/api/offerings?id=' + encodeURIComponent(btn.dataset.id), { method: 'DELETE' })
        .then(function (res) {
          if (res.ok) { toast('Course deleted.'); loadCourses(); return; }
          setBusy(btn, false);
          toast('Could not delete the course.', true);
        })
        .catch(function () { setBusy(btn, false); toast('Could not reach the server.', true); });
    });
  });

  $('studentCourse').addEventListener('change', function (e) {
    studentCourse = e.target.value;
    renderStudents();
  });

  // ---- Bulk selection ---------------------------------------------------------
  var selectedStudents = {};
  var visibleStudentIds = [];

  function updateBulkBar() {
    var known = {};
    students.forEach(function (s) { known[s.id] = true; });
    var ids = Object.keys(selectedStudents).filter(function (id) { return selectedStudents[id] && known[id]; });
    $('bulkCount').textContent = ids.length + ' selected';
    $('bulkBar').hidden = ids.length === 0;
    var all = $('selectAllVisible');
    if (all) {
      all.checked = visibleStudentIds.length > 0 && visibleStudentIds.every(function (id) { return !!selectedStudents[id]; });
    }
  }

  function populateBulkCourse() {
    var sel = $('bulkCourse');
    if (!sel) return;
    if (!courses.length) {
      sel.innerHTML = '<option value="">Add a course first</option>';
      return;
    }
    sel.innerHTML = courses.map(function (c) {
      return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.subject + ' | ' + c.className + ' | Sem ' + c.semester + ' | ' + capitalise(c.shift) + (c.session ? ' | ' + c.session : '')) + '</option>';
    }).join('');
  }

  // Moves every selected student into the chosen course (class, semester, subject, shift).
  function applyBulkCourse() {
    var offeringId = $('bulkCourse').value;
    var targets = students.filter(function (s) { return selectedStudents[s.id]; });
    if (!offeringId || !courses.length) { toast('Choose a course first.', true); return; }
    if (!targets.length) { toast('Select at least one student.', true); return; }
    var done = 0, failed = 0;
    setBulkBusy(true);
    targets.reduce(function (chain, s) {
      return chain.then(function () {
        return authedFetch('/api/students/' + encodeURIComponent(s.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'assign-course', offeringId: offeringId }),
        })
          .then(function (res) { if (res.ok) done++; else failed++; })
          .catch(function () { failed++; });
      });
    }, Promise.resolve()).then(function () {
      setBulkBusy(false);
      selectedStudents = {};
      toast('Moved ' + done + ' student' + (done === 1 ? '' : 's') + ' to the course' + (failed ? '. ' + failed + ' could not be updated.' : '.'), failed > 0);
      loadStudents();
    });
  }

  function setBulkBusy(on) {
    ['bulkAssign', 'bulkApprove', 'bulkReject', 'bulkClear'].forEach(function (id) {
      var el = $(id);
      if (el) el.disabled = on;
    });
  }

  // Applies one action to every selected account that isn't already in that state, one request at a time.
  function applyBulk(action) {
    var targets = students.filter(function (s) {
      return selectedStudents[s.id] && (action === 'approve' ? s.status !== 'approved' : s.status !== 'rejected');
    });
    if (!targets.length) {
      toast('Nothing to change in the selection.', true);
      return;
    }
    var done = 0, failed = 0;
    setBulkBusy(true);
    targets.reduce(function (chain, s) {
      return chain.then(function () {
        return authedFetch('/api/students/' + encodeURIComponent(s.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: action }),
        })
          .then(function (res) { if (res.ok) done++; else failed++; })
          .catch(function () { failed++; });
      });
    }, Promise.resolve()).then(function () {
      setBulkBusy(false);
      selectedStudents = {};
      var noun = done === 1 ? 'account' : 'accounts';
      toast((action === 'approve' ? 'Approved ' : 'Rejected ') + done + ' ' + noun + (failed ? '. ' + failed + ' could not be updated.' : '.'), failed > 0);
      loadStudents();
    });
  }

  // Class table: totals, pending, approved, and shift counts per class.
  function renderInsights() {
    var box = $('studentInsights');
    if (!box) return;
    if (!students.length) { box.innerHTML = ''; return; }
    var rows = {};
    students.forEach(function (s) {
      var key = s.className || 'No class';
      var r = rows[key] || (rows[key] = { total: 0, pending: 0, approved: 0, morning: 0, evening: 0 });
      r.total++;
      if (s.status === 'pending' || s.status === 'approved') r[s.status]++;
      if (s.shift === 'morning') r.morning++;
      if (s.shift === 'evening') r.evening++;
    });
    var keys = Object.keys(rows).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
    box.innerHTML =
      '<div class="insights-wrap"><table class="insights-table"><thead><tr>' +
        '<th>Class</th><th>Total</th><th>Pending</th><th>Approved</th><th>Morning</th><th>Evening</th>' +
      '</tr></thead><tbody>' +
      keys.map(function (k) {
        var r = rows[k];
        return '<tr><td>' + escapeHtml(k) + '</td><td>' + r.total + '</td><td>' + r.pending + '</td><td>' + r.approved +
          '</td><td>' + r.morning + '</td><td>' + r.evening + '</td></tr>';
      }).join('') +
      '</tbody></table></div>';
  }

  function updateStudent(btn, action) {
    setBusy(btn, true);
    authedFetch('/api/students/' + encodeURIComponent(btn.dataset.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action }),
    })
      .then(function (res) {
        if (res.ok) {
          toast(action === 'approve' ? 'Account approved.' : 'Account updated.');
          loadStudents();
          return;
        }
        setBusy(btn, false);
        toast('Could not update that account.', true);
      })
      .catch(function () { setBusy(btn, false); toast('Could not reach the server.', true); });
  }

  function deleteStudent(btn) {
    confirmAction({
      title: 'Delete ' + btn.dataset.name + '?',
      message: 'This permanently deletes the account for ' + btn.dataset.email + '. They will not be able to log in, and every project they submitted will be removed. This cannot be undone.',
      confirmText: 'Delete account',
      danger: true,
    }).then(function (ok) {
      if (!ok) return;
      setBusy(btn, true);
      authedFetch('/api/students/' + encodeURIComponent(btn.dataset.id), { method: 'DELETE' })
        .then(function (res) {
          if (res.ok) {
            toast('Account deleted.');
            loadStudents();
            loadAdminProjects();
            return;
          }
          setBusy(btn, false);
          if (res.status === 404) {
            toast('That account no longer exists.', true);
            loadStudents();
          } else {
            toast('Could not delete that account.', true);
          }
        })
        .catch(function () { setBusy(btn, false); toast('Could not reach the server.', true); });
    });
  }

  studentsListEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    if (btn.dataset.act === 'delete-student') deleteStudent(btn);
    else if (btn.dataset.act === 'approve' || btn.dataset.act === 'reject') updateStudent(btn, btn.dataset.act);
    else if (btn.dataset.act === 'view-id') viewIdCard(btn);
  });

  // ---- Student projects ---------------------------------------------------
  var projectsListEl = $('adminProjectsList');

  function loadAdminProjects() {
    fetchJson('/api/projects?admin=1')
      .then(function (r) {
        if (!r.ok) throw new Error('projects');
        var projects = r.data.projects || [];
        setCount('projectCount', projects.length);
        stats.pendingProjects = countPending(projects);
        renderStats();
        if (!projects.length) {
          projectsListEl.innerHTML = '<p class="empty-note">No projects submitted yet.</p>';
          return;
        }
        projectsListEl.innerHTML = projects.map(function (p) {
          var id = escapeHtml(p.id);
          var gh = safeUrl(p.githubUrl);
          var status = p.status || 'pending';
          var actions = '';
          if (status !== 'approved') actions += '<button type="button" class="act act-approve" data-act="approve-project" data-id="' + id + '">Approve</button>';
          if (status !== 'rejected') actions += '<button type="button" class="act act-reject" data-act="reject-project" data-id="' + id + '">' + (status === 'approved' ? 'Hide' : 'Reject') + '</button>';
          return (
            '<div class="item">' +
              '<div class="item-main">' +
                '<h4>' + escapeHtml(p.title) + '</h4>' +
                '<p>by ' + escapeHtml(p.studentName) + (gh ? ' &middot; <a href="' + escapeHtml(gh) + '" target="_blank" rel="noopener" style="color:var(--brass)">GitHub</a>' : '') + '</p>' +
                '<p class="item-note">' + escapeHtml((p.tech || []).join(', ')) + '</p>' +
              '</div>' +
              '<div class="item-side">' +
                '<span class="pill pill-' + escapeHtml(status) + '">' + escapeHtml(status) + '</span>' +
                '<div class="item-actions">' + actions + '</div>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      })
      .catch(function () { showListError(projectsListEl, 'Could not load projects.', loadAdminProjects); });
  }

  projectsListEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var action = btn.dataset.act === 'approve-project' ? 'approve' : 'reject';
    setBusy(btn, true);
    authedFetch('/api/projects/' + encodeURIComponent(btn.dataset.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action }),
    })
      .then(function (res) {
        if (res.ok) { loadAdminProjects(); return; }
        setBusy(btn, false);
        toast('Could not update project.', true);
      })
      .catch(function () { setBusy(btn, false); toast('Could not reach the server.', true); });
  });

  // ---- Reviews ------------------------------------------------------------
  var reviewsListEl = $('reviewsList');

  function loadReviews() {
    authedFetch('/api/reviews?admin=1')
      .then(function (res) { return res.json(); })
      .then(function (data) {
        var reviews = data.reviews || [];
        setCount('reviewCount', reviews.length);
        stats.pendingReviews = countPending(reviews);
        renderStats();
        if (!reviews.length) { reviewsListEl.innerHTML = '<p class="empty-note">No reviews yet.</p>'; return; }
        reviewsListEl.innerHTML = reviews.map(function (r) {
          var rating = Math.max(0, Math.min(5, Number(r.rating) || 0));
          var stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
          var photo = r.photo && /^data:image\/(jpeg|png|webp);base64,/.test(r.photo)
            ? '<img src="' + r.photo + '" alt="" width="44" height="44" style="width:44px;height:44px;border-radius:50%;object-fit:cover;float:left;margin:0 12px 6px 0">'
            : '';
          var proj = safeUrl(r.project) ? '<p class="item-note"><a href="' + escapeHtml(r.project) + '" target="_blank" rel="noopener nofollow" style="color:var(--brass)">' + escapeHtml(r.project) + '</a></p>' : '';
          var status = r.status || 'pending';
          var label = status === 'approved' ? 'Live' : status === 'rejected' ? 'Rejected' : 'Pending';
          var pillClass = status === 'approved' ? 'pill-live' : status === 'rejected' ? 'pill-rejected' : 'pill-pending';
          var id = escapeHtml(r.id);
          var actions = '';
          if (status !== 'approved') actions += '<button type="button" class="act act-approve" data-act="approve" data-id="' + id + '">Approve</button>';
          if (status !== 'rejected') actions += '<button type="button" class="act act-reject" data-act="reject" data-id="' + id + '">' + (status === 'approved' ? 'Hide' : 'Reject') + '</button>';
          actions += '<button type="button" class="act act-danger" data-act="delete-review" data-id="' + id + '" data-name="' + escapeHtml(r.name) + '">Delete</button>';
          return (
            '<div class="item">' +
              '<div class="item-main">' + photo +
                '<h4>' + escapeHtml(r.name) + (r.role ? ' <span style="font-weight:400;font-size:13px;color:var(--adm-muted)">&middot; ' + escapeHtml(r.role) + '</span>' : '') + '</h4>' +
                '<p style="color:#f59e0b;letter-spacing:1px">' + stars + '</p>' +
                '<p style="margin-top:6px">' + escapeHtml(r.content) + '</p>' +
                proj +
              '</div>' +
              '<div class="item-side">' +
                '<p class="item-note">' + fmtDate(r.createdAt) + '</p>' +
                '<span class="pill ' + pillClass + '">' + label + '</span>' +
                '<div class="item-actions">' + actions + '</div>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      })
      .catch(function () { showListError(reviewsListEl, 'Could not load reviews.', loadReviews); });
  }

  reviewsListEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    if (btn.dataset.act === 'delete-review') {
      confirmAction({
        title: 'Delete this review?',
        message: 'The review by ' + btn.dataset.name + ' will be removed permanently. This cannot be undone.',
        confirmText: 'Delete review',
        danger: true,
      }).then(function (ok) {
        if (!ok) return;
        setBusy(btn, true);
        authedFetch('/api/reviews/' + encodeURIComponent(btn.dataset.id), { method: 'DELETE' })
          .then(function (res) {
            if (res.ok) { toast('Review deleted.'); loadReviews(); return; }
            setBusy(btn, false);
            toast('Could not delete review.', true);
          })
          .catch(function () { setBusy(btn, false); toast('Could not reach the server.', true); });
      });
      return;
    }
    setBusy(btn, true);
    authedFetch('/api/reviews/' + encodeURIComponent(btn.dataset.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: btn.dataset.act }),
    })
      .then(function (res) {
        if (res.ok) { loadReviews(); return; }
        setBusy(btn, false);
        toast('Could not update review.', true);
      })
      .catch(function () { setBusy(btn, false); toast('Could not reach the server.', true); });
  });
})();
