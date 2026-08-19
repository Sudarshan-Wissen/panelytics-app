import { ThemeProvider } from './providers/theme-provider';
import { Navbar } from './features/navigation';
import './App.css';

function App() {
  return (
    <ThemeProvider defaultTheme="light">
      <div className="appLayout">
        <Navbar />
        
        {/* Placeholder Main Content Area */}
        <main className="mainContainer">
          <div className="placeholderCard">
            <h2 className="placeholderTitle">
              Welcome to PANELYTICS
            </h2>
            <p className="placeholderDescription">
              The Hiring Analyst dashboard. Navigation header with Wissen logo and dark mode toggle is now active.
            </p>
          </div>
        </main>
      </div>
    </ThemeProvider>
  );
}

export default App;
