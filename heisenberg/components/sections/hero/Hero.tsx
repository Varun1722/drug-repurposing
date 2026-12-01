import "./hero.css";
import { FeaturedNews } from "./FeaturedNews";
import { HeroMatrixRain } from "./HeroMatrixRain";
import { HeroStage } from "./HeroStage";
import { HeroTitle } from "./HeroTitle";
import {
  FEATURED_ITEMS,
  HERO_SUBTITLE_A,
  HERO_SUBTITLE_B,
  HERO_TITLE,
} from "./content";

/**
 * Hero (`#hero > section.glass-stage`, aria-label "Hero"). Server component;
 * the first client boundary is `HeroStage`, which receives the server-rendered
 * headline/subtitle as props so the SSR HTML already contains the per-letter
 * spans (the reveal animation starts at first paint, before hydration).
 */
export function Hero() {
  return (
    <HeroStage
      title={<HeroTitle text={HERO_TITLE} />}
      subtitle={
        <p className="hero-subtitle mt-5 max-w-md text-pretty text-body-lg leading-[1.4] text-[var(--glass-stage-fg)] tablet:mt-6 tablet:max-w-xl">
          {HERO_SUBTITLE_A} <br className="hidden tablet:block" />
          {HERO_SUBTITLE_B}
        </p>
      }
      aside={<FeaturedNews items={FEATURED_ITEMS} />}
      underlay={<HeroMatrixRain />}
    />
  );
}
