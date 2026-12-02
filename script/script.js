import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const supabase_url = "https://tjzutvmydgaqohwmxazo.supabase.co";
const supabase_key = "sb_publishable_VWDJ_sKWRJrqpXI-rBiMKQ_JGV_EmjV";

const db = createClient(supabase_url, supabase_key);

// Status values stored in watchlist_items.status (change if yours differ)
const STATUS = { plan: 'plan', watching: 'watching', done: 'completed' };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

/* ---------- Poster helper: real image, or gradient placeholder ---------- */
function posterHTML(movie, cls = 'poster') {
  return movie.poster_url
    ? `<img class="${cls}" src="${esc(movie.poster_url)}" alt="${esc(movie.title)} poster" loading="lazy">`
    : `<div class="${cls} poster--sample" role="img" aria-label="${esc(movie.title)}"></div>`;
}

/* ---------- Recently added (from movies) ---------- */
async function loadRecentlyAdded() {
  const mount = $('recently-added');
  if (!mount) return;

  const { data, error } = await db
    .from('movies')
    .select('id, title, release_year, director, poster_url, created_at')
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) {
    console.error('Recently added failed:', error);
    mount.innerHTML = `<p class="page-note">Could not load movies.</p>`;
    return;
  }
  if (!data.length) {
    mount.innerHTML = `<p class="page-note">No titles yet. Add your first one!</p>`;
    return;
  }

  mount.innerHTML = data.map((m) => `
    <article class="movie-card">
      ${posterHTML(m, 'movie-poster')}
      <h3>${esc(m.title)}</h3>
      <p class="title-meta">${esc(m.release_year ?? '')}${m.director ? ' · ' + esc(m.director) : ''}</p>
    </article>
  `).join('');
}

/* ---------- Currently watching (watchlist_items + movies) ---------- */
async function loadCurrentlyWatching() {
  const mount = $('currently-watching');
  if (!mount) return;

  const { data, error } = await db
    .from('watchlist_items')
    .select('id, notes, updated_at, movies ( title, release_year, director, runtime_minutes, poster_url )')
    .eq('status', STATUS.watching)
    .order('updated_at', { ascending: false })
    .limit(3);

  if (error) {
    console.error('Currently watching failed:', error);
    mount.innerHTML = `<p class="page-note">Could not load your list.</p>`;
    return;
  }
  if (!data.length) {
    mount.innerHTML = `<p class="page-note">Nothing in progress right now.</p>`;
    return;
  }

  mount.innerHTML = `<div class="watching-list">` + data.map(({ movies: m, notes }) => `
    <article class="title-card">
      <div class="title-main">
        ${posterHTML(m)}
        <div class="title-info">
          <h3>${esc(m.title)}</h3>
          <p class="title-meta">${esc(m.release_year ?? '')}${m.director ? ' · ' + esc(m.director) : ''}</p>
          ${m.runtime_minutes ? `<p class="title-meta">${m.runtime_minutes} min</p>` : ''}
          ${notes ? `<p class="title-meta title-meta--strong">${esc(notes)}</p>` : ''}
        </div>
      </div>
    </article>
  `).join('') + `</div>`;
}

/* ---------- Stats + watchlist-at-a-glance ---------- */
async function countRows(table, status) {
  let q = db.from(table).select('*', { count: 'exact', head: true });
  if (status) q = q.eq('status', status);
  const { count, error } = await q;
  if (error) { console.error(`Count failed (${table}):`, error); return 0; }
  return count ?? 0;
}

async function loadStats() {
  if (!$('stat-total')) return;

  const [total, plan, watching, done] = await Promise.all([
    countRows('movies'),
    countRows('watchlist_items', STATUS.plan),
    countRows('watchlist_items', STATUS.watching),
    countRows('watchlist_items', STATUS.done),
  ]);

  $('stat-total').textContent = total;
  $('count-plan').textContent = plan;
  $('count-watching').textContent = watching;
  $('count-done').textContent = done;
  $('watching-count').textContent = watching;
  $('stat-rated').textContent = done;

  // Resize the colored bar to match real counts
  const bar = document.querySelectorAll('.glance-bar .seg');
  [plan, watching, done].forEach((n, i) => { if (bar[i]) bar[i].style.flex = Math.max(n, 0.2); });

  // Finished this month + average rating
  const startOfMonth = new Date(); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);
  const startOfLast = new Date(startOfMonth); startOfLast.setMonth(startOfLast.getMonth() - 1);

  const { data: finished, error } = await db
    .from('watchlist_items')
    .select('rating, watched_at')
    .eq('status', STATUS.done);

  if (error) { console.error('Finished stats failed:', error); return; }

  const thisMonth = finished.filter((r) => r.watched_at && new Date(r.watched_at) >= startOfMonth).length;
  const lastMonth = finished.filter((r) => {
    if (!r.watched_at) return false;
    const d = new Date(r.watched_at);
    return d >= startOfLast && d < startOfMonth;
  }).length;

  $('stat-month').textContent = thisMonth;
  const diff = thisMonth - lastMonth;
  const lastName = startOfLast.toLocaleDateString('en-US', { month: 'long' });
  $('stat-month-diff').textContent =
    diff === 0 ? `Same as ${lastName}` : `${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} than ${lastName}`;

  const ratings = finished.map((r) => r.rating).filter((r) => r != null);
  $('stat-rating').textContent = ratings.length
    ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)
    : '–';
}

/* ---------- Add title button ---------- */
const addTitleButton = document.querySelector('#add-title-button');

if (addTitleButton) {
  addTitleButton.addEventListener('click', async () => {
    const title = window.prompt('Movie title');
    if (!title?.trim()) return;

    const releaseYear = window.prompt('Release year', '');
    const director = window.prompt('Director', '');
    const runtimeMinutes = window.prompt('Runtime (minutes)', '');
    const synopsis = window.prompt('Synopsis', '');
    const posterUrl = window.prompt('Poster image URL (optional)', '');

    const movie = {
      title: title.trim(),
      release_year: releaseYear ? Number(releaseYear) : null,
      director: director?.trim() || null,
      runtime_minutes: runtimeMinutes ? Number(runtimeMinutes) : null,
      synopsis: synopsis?.trim() || null,
      poster_url: posterUrl?.trim() || null,
    };

    if (movie.release_year !== null && !Number.isInteger(movie.release_year)) {
      window.alert('Release year must be a whole number.');
      return;
    }
    if (movie.runtime_minutes !== null && !Number.isInteger(movie.runtime_minutes)) {
      window.alert('Runtime must be a whole number.');
      return;
    }

    const { error } = await db.from('movies').insert(movie).select();

    if (error) {
      console.error('Could not add movie:', error);
      window.alert(`Could not add movie: ${error.message}`);
      return;
    }

    window.alert(`${movie.title} was added successfully.`);
    loadRecentlyAdded();
    loadStats();
  });
}

/* ---------- Go ---------- */
loadRecentlyAdded();
loadCurrentlyWatching();
loadStats();