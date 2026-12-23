/**
 * Home route (/): the landing hero.
 */
import { Hero } from '../features/landing';

export function HomePage() {
  return (
    <div className="homePage">
      <Hero />
    </div>
  );
}

export default HomePage;
