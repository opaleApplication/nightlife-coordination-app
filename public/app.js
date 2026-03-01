const state = {
  user: null,
  location: "",
  bars: []
};

const refs = {
  searchForm: document.getElementById("search-form"),
  locationInput: document.getElementById("location-input"),
  statusMessage: document.getElementById("status-message"),
  resultsTitle: document.getElementById("results-title"),
  resultsGrid: document.getElementById("results-grid"),
  authState: document.getElementById("auth-state"),
  registerForm: document.getElementById("register-form"),
  loginForm: document.getElementById("login-form"),
  logoutButton: document.getElementById("logout-button")
};

function setStatus(message, isError = false) {
  refs.statusMessage.textContent = message || "";
  refs.statusMessage.style.color = isError ? "#9f1f1f" : "";
}

function setUrlLocation(location) {
  const nextLocation = String(location || "").trim();
  const url = new URL(window.location.href);

  if (nextLocation) {
    url.searchParams.set("location", nextLocation);
  } else {
    url.searchParams.delete("location");
  }

  window.history.replaceState({}, "", url);
}

function renderAuthState() {
  if (!state.user) {
    refs.authState.innerHTML = "<p>Not logged in</p>";
    refs.logoutButton.classList.add("hidden");
    return;
  }

  refs.authState.innerHTML = `<p>Connected as <strong>${state.user.username}</strong></p>`;
  refs.logoutButton.classList.remove("hidden");
}

function formatMeta(bar) {
  const chunks = [];
  if (bar.address) chunks.push(bar.address);
  if (typeof bar.rating === "number") {
    const reviewText = typeof bar.reviewCount === "number" ? ` (${bar.reviewCount} reviews)` : "";
    chunks.push(`Rating: ${bar.rating}${reviewText}`);
  }
  return chunks.join(" | ");
}

function renderBars() {
  if (!state.bars.length) {
    refs.resultsGrid.innerHTML = `<p class="empty-state">No bars found for this location.</p>`;
    return;
  }

  const cards = state.bars
    .map((bar) => {
      const buttonLabel = bar.userGoing ? "I'm not going anymore" : "I'm going tonight";
      const imageHtml = bar.imageUrl
        ? `<img class="bar-image" src="${bar.imageUrl}" alt="${bar.name}" loading="lazy" />`
        : `<div class="bar-image"></div>`;

      return `
        <article class="bar-card">
          ${imageHtml}
          <div class="bar-content">
            <h3 class="bar-title">${bar.name}</h3>
            <p class="bar-meta">${formatMeta(bar)}</p>
            <div class="bar-stats">
              <span class="going-pill">${bar.goingCount} going tonight</span>
              <button type="button" data-bar-id="${bar.id}">
                ${buttonLabel}
              </button>
            </div>
            ${bar.url ? `<a href="${bar.url}" target="_blank" rel="noreferrer">Open on Yelp</a>` : ""}
          </div>
        </article>
      `;
    })
    .join("");

  refs.resultsGrid.innerHTML = cards;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function loadBars(location) {
  const query = String(location || "").trim();
  if (!query) return;

  state.location = query;
  localStorage.setItem("nightlife:lastLocation", query);
  setUrlLocation(query);

  refs.resultsTitle.textContent = `Bars in ${query}`;
  setStatus("Loading bars...");

  const { response, body } = await fetchJson(`/api/bars?location=${encodeURIComponent(query)}`);
  if (!response.ok) {
    state.bars = [];
    renderBars();
    setStatus(body.error || "Could not fetch bars.", true);
    return;
  }

  state.bars = Array.isArray(body.bars) ? body.bars : [];
  renderBars();
  setStatus(
    body.poweredByYelp
      ? `Results loaded from Yelp for ${body.location}.`
      : `Showing demo results for ${body.location}. Add YELP_API_KEY for live Yelp data.`
  );
}

async function joinOrLeaveBar(barId) {
  const bar = state.bars.find((item) => item.id === barId);
  if (!bar) return;

  if (!state.user) {
    setStatus("Please login to mark that you're going tonight.", true);
    refs.loginForm.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  const method = bar.userGoing ? "DELETE" : "POST";
  const { response, body } = await fetchJson(`/api/bars/${encodeURIComponent(barId)}/going`, {
    method,
    body: JSON.stringify({ location: state.location })
  });

  if (response.status === 401) {
    setStatus("Your session expired. Please login again.", true);
    state.user = null;
    renderAuthState();
    return;
  }

  if (!response.ok) {
    setStatus(body.error || "Could not update your attendance.", true);
    return;
  }

  bar.userGoing = body.userGoing;
  bar.goingCount = body.goingCount;
  renderBars();
}

async function refreshAuth() {
  const { response, body } = await fetchJson("/api/auth/me");
  if (!response.ok) return;

  state.user = body.authenticated ? body.user : null;
  renderAuthState();

  const urlLocation = new URL(window.location.href).searchParams.get("location");
  const cachedLocation = localStorage.getItem("nightlife:lastLocation");
  const lastSearch = body.lastSearch;
  const initialLocation = urlLocation || lastSearch || cachedLocation || "";

  if (initialLocation) {
    refs.locationInput.value = initialLocation;
    await loadBars(initialLocation);
  } else {
    setStatus("Search for a city to start.");
  }
}

async function handleAuthSubmit(form, endpoint) {
  const formData = new FormData(form);
  const payload = {
    username: String(formData.get("username") || "").trim(),
    password: String(formData.get("password") || "")
  };

  const { response, body } = await fetchJson(endpoint, {
    method: "POST",
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    setStatus(body.error || "Authentication failed.", true);
    return;
  }

  state.user = body.user || null;
  renderAuthState();
  form.reset();

  const searchToRestore = state.location || body.lastSearch || localStorage.getItem("nightlife:lastLocation");
  setStatus(`Welcome ${state.user.username}.`);

  if (searchToRestore) {
    refs.locationInput.value = searchToRestore;
    await loadBars(searchToRestore);
  }
}

refs.searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await loadBars(refs.locationInput.value);
});

refs.registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await handleAuthSubmit(refs.registerForm, "/api/auth/register");
});

refs.loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await handleAuthSubmit(refs.loginForm, "/api/auth/login");
});

refs.logoutButton.addEventListener("click", async () => {
  const { response, body } = await fetchJson("/api/auth/logout", {
    method: "POST"
  });
  if (!response.ok) {
    setStatus(body.error || "Could not logout.", true);
    return;
  }

  state.user = null;
  renderAuthState();
  setStatus("Logged out.");
});

refs.resultsGrid.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-bar-id]");
  if (!button) return;
  const barId = button.getAttribute("data-bar-id");
  await joinOrLeaveBar(barId);
});

refreshAuth();

