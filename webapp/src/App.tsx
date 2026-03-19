import React, { useState, useEffect } from 'react';
import {
  Box,
  AppBar,
  Toolbar,
  Typography,
  Tabs,
  Tab,
  IconButton,
  ThemeProvider,
  CssBaseline
} from '@mui/material';
import { Settings as SettingsIcon } from '@mui/icons-material';
import { theme } from './theme';
import { ProjectsTab } from './components/ProjectsTab';
import { RepositoriesTab } from './components/RepositoriesTab';
import { HashTab } from './components/HashTab';
import { ManageTab } from './components/ManageTab';
import { SideDrawer } from './components/SideDrawer';
import { useAuth } from './AuthContext';
import { LoginForm } from './components/LoginForm';

const App: React.FC = () => {
  const [tabValue, setTabValue] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user } = useAuth();
  const isAdmin = user?.role !== 'developer';

  useEffect(() => {
    if (!isAdmin && tabValue === 3) {
      setTabValue(0);
    }
  }, [isAdmin, tabValue]);

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue);
  };

  if (!user) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LoginForm />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        width: '100vw',
        overflow: 'hidden'
      }}>
        {/* Header with integrated tabs */}
        <AppBar position="static" sx={{ bgcolor: 'primary.main' }}>
          <Toolbar sx={{ 
            width: '100%', 
            minHeight: '120px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            position: 'relative',
            py: 3
          }}>
            {/* Icons on the right */}
            <Box sx={{
              position: 'absolute',
              right: 16,
              top: 16,
              display: 'flex',
              gap: 1,
              zIndex: 10
            }}>
              <IconButton 
                color="inherit" 
                sx={{ 
                  bgcolor: 'rgba(255, 255, 255, 0.1)',
                  '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.2)' }
                }}
              >
                <Box sx={{ 
                  width: 24, 
                  height: 24, 
                  borderRadius: '50%', 
                  bgcolor: 'rgba(255, 255, 255, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <Typography variant="caption" sx={{ fontWeight: 'bold', fontSize: '12px' }}>
                    U
                  </Typography>
                </Box>
              </IconButton>
              <IconButton 
                color="inherit" 
                onClick={() => setDrawerOpen(true)}
                sx={{ 
                  bgcolor: 'rgba(255, 255, 255, 0.1)',
                  '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.2)' }
                }}
              >
                <SettingsIcon />
              </IconButton>
            </Box>
            
            {/* Centered content */}
            <Box sx={{ 
              display: 'flex', 
              flexDirection: 'column', 
              alignItems: 'center',
              textAlign: 'center',
              mb: 2
            }}>
              <Typography variant="body2" sx={{ 
                color: 'rgba(255, 255, 255, 0.9)',
                fontSize: '0.875rem'
              }}>
                {new Date().toLocaleDateString('en-US')} - {new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
              </Typography>
            </Box>

            {/* Integrated Tabs */}
            <Box sx={{ 
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              display: 'flex'
            }}>
              <Tabs 
                value={tabValue} 
                onChange={handleTabChange} 
                sx={{ 
                  width: '100%',
                  '& .MuiTabs-indicator': {
                    display: 'none'
                  }
                }}
              >
                <Tab 
                  label="Projects" 
                  sx={{
                    color: 'rgba(255, 255, 255, 0.7)',
                    bgcolor: tabValue === 0 ? 'white' : 'rgba(255, 255, 255, 0.05)',
                    borderRadius: '8px 8px 0 0',
                    mx: 0.5,
                    mb: 0,
                    minHeight: 48,
                    '&.Mui-selected': {
                      color: 'primary.main',
                      bgcolor: 'white'
                    },
                    '&:hover': {
                      bgcolor: tabValue === 0 ? 'white' : 'rgba(255, 255, 255, 0.1)'
                    }
                  }}
                />
                <Tab 
                  label="Repositories" 
                  sx={{
                    color: 'rgba(255, 255, 255, 0.7)',
                    bgcolor: tabValue === 1 ? 'white' : 'rgba(255, 255, 255, 0.05)',
                    borderRadius: '8px 8px 0 0',
                    mx: 0.5,
                    mb: 0,
                    minHeight: 48,
                    '&.Mui-selected': {
                      color: 'primary.main',
                      bgcolor: 'white'
                    },
                    '&:hover': {
                      bgcolor: tabValue === 1 ? 'white' : 'rgba(255, 255, 255, 0.1)'
                    }
                  }}
                />
                <Tab 
                  label="Hash Management" 
                  sx={{
                    color: 'rgba(255, 255, 255, 0.7)',
                    bgcolor: tabValue === 2 ? 'white' : 'rgba(255, 255, 255, 0.05)',
                    borderRadius: '8px 8px 0 0',
                    mx: 0.5,
                    mb: 0,
                    minHeight: 48,
                    '&.Mui-selected': {
                      color: 'primary.main',
                      bgcolor: 'white'
                    },
                    '&:hover': {
                      bgcolor: tabValue === 2 ? 'white' : 'rgba(255, 255, 255, 0.1)'
                    }
                  }}
                />
                {isAdmin && (
                  <Tab
                    label="Manage"
                    sx={{
                      color: 'rgba(255, 255, 255, 0.7)',
                      bgcolor: tabValue === 3 ? 'white' : 'rgba(255, 255, 255, 0.05)',
                      borderRadius: '8px 8px 0 0',
                      mx: 0.5,
                      mb: 0,
                      minHeight: 48,
                      '&.Mui-selected': {
                        color: 'primary.main',
                        bgcolor: 'white'
                      },
                      '&:hover': {
                        bgcolor: tabValue === 3 ? 'white' : 'rgba(255, 255, 255, 0.1)'
                      }
                    }}
                  />
                )}
              </Tabs>
            </Box>
          </Toolbar>
        </AppBar>

        {/* Tab Content */}
        <Box sx={{ 
          flexGrow: 1, 
          overflow: 'auto', 
          backgroundColor: 'background.default',
          width: '100%',
          display: 'flex',
          flexDirection: 'column'
        }}>
          {tabValue === 0 && <ProjectsTab />}
          {tabValue === 1 && <RepositoriesTab />}
          {tabValue === 2 && <HashTab />}
          {isAdmin && tabValue === 3 && <ManageTab />}
        </Box>

        {/* Drawer */}
        <SideDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      </Box>
    </ThemeProvider>
  );
};

export default App;
