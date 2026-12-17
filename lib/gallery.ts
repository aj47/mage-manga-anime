/** Finished examples shown on the landing page. Their media is in /public/gallery, made with this app. */
export const GALLERY = [
  {
    slug: "storm",
    title: "Last Letter, Lightning Run",
    logline: "A teenage courier races a furious storm spirit across neon rooftops to hand one final letter to a waiting old man.",
    idea: "A courier girl outruns a storm spirit across neon rooftops to deliver one last letter.",
    style: "shonen",
  },
  {
    slug: "barista",
    title: "First Cup, First Spark",
    logline: "A nervous robot barista pours her first-ever cup of coffee for a lonely rainy-night customer.",
    idea: "A shy robot barista serves its very first customer on a rainy night.",
    style: "shojo",
  },
] as const;

export const galleryMedia = (slug: string) => ({
  pageUrl: `/gallery/${slug}/page.jpg`,
  filmUrl: `/gallery/${slug}/film.mp4`,
  posterUrl: `/gallery/${slug}/poster.jpg`,
});
