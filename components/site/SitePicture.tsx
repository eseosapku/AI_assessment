'use client'

import { useEffect, useRef, useState } from 'react'
import s from './site-picture.module.css'

/**
 * The website's opening picture (the sky and the wave of chapter tiles), fixed behind a page.
 * Used by the sign-in pages and the first-time setup, so leaving the website feels like the same place.
 * Wide screens: the picture fills the screen, the wave on the right. Narrow ones: sky at the top,
 * the wave across the bottom, as on the home page.
 */
export default function SitePicture() {
  const img = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)
  // A picture already decoded before the page woke up never fires onLoad.
  useEffect(() => {
    if (img.current?.complete) setLoaded(true)
  }, [])
  return (
    <div className={s.world} aria-hidden="true">
      <picture className={s.scene} data-on={loaded}>
        <source type="image/avif" srcSet="/home/d/poster-1500.avif 1500w, /home/d/poster-2400.avif 2400w" sizes="(max-width: 899px) 200vw, 100vw" />
        {/* eslint-disable-next-line @next/next/no-img-element -- the home page's own picture, with its sizes */}
        <img
          ref={img}
          src="/home/d/poster-1500.webp"
          srcSet="/home/d/poster-1500.webp 1500w, /home/d/poster-2400.webp 2400w"
          sizes="(max-width: 899px) 200vw, 100vw"
          alt=""
          decoding="async"
          fetchPriority="high"
          onLoad={() => setLoaded(true)}
        />
      </picture>
    </div>
  )
}
