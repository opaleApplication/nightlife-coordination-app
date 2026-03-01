function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildDemoBars(location) {
  const label = location || "your area";
  const key = slugify(label) || "area";

  return [
    "The Neon Room",
    "Moonlight Social",
    "Last Call House",
    "Velvet Tap",
    "Downtown Spirits",
    "Afterhours Club"
  ].map((name, index) => ({
    id: `demo-${key}-${index + 1}`,
    name,
    address: label,
    imageUrl: "",
    url: "",
    rating: null,
    reviewCount: null
  }));
}

function mapYelpBusiness(business) {
  const address = Array.isArray(business?.location?.display_address)
    ? business.location.display_address.join(", ")
    : "";

  return {
    id: business.id,
    name: business.name,
    address,
    imageUrl: business.image_url || "",
    url: business.url || "",
    rating: typeof business.rating === "number" ? business.rating : null,
    reviewCount: typeof business.review_count === "number" ? business.review_count : null
  };
}

async function searchBars(location) {
  const query = String(location || "").trim();
  if (!query) return [];

  const apiKey = process.env.YELP_API_KEY;
  if (!apiKey) {
    return buildDemoBars(query);
  }

  const url = new URL("https://api.yelp.com/v3/businesses/search");
  url.searchParams.set("location", query);
  url.searchParams.set("categories", "bars");
  url.searchParams.set("limit", "20");

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      accept: "application/json"
    }
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Yelp API error (${response.status}): ${details.slice(0, 200)}`);
  }

  const payload = await response.json();
  const businesses = Array.isArray(payload.businesses) ? payload.businesses : [];
  return businesses.map(mapYelpBusiness);
}

module.exports = { searchBars };

