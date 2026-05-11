import { Link, Route, Routes } from 'react-router-dom';
import { Home } from './pages/Home';
import { Detail } from './pages/Detail';
import { Footer } from './components/Footer';

export const App = () => (
  <div className="app">
    <header className="header">
      <Link to="/" className="brand">
        <span className="brand-dot" />
        <span>Earthquake Tracker</span>
        <span className="brand-tag">PostgreSQL From Zero</span>
      </Link>
    </header>
    <main className="main">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/quake/:id" element={<Detail />} />
      </Routes>
    </main>
    <Footer />
  </div>
);
