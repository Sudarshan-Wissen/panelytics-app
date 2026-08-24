import { ThemeProvider } from './providers/theme-provider';
import { AppRoutes } from './routes';
import './App.css';

function App() {
  return (
    <ThemeProvider defaultTheme="light">
      <AppRoutes />
    </ThemeProvider>
  );
}

export default App;
