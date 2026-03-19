import React, { useState } from 'react';
import {
  Drawer,
  Box,
  Typography,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Divider,
  Button
} from '@mui/material';
import {
  Description as DescriptionIcon,
  Logout as LogoutIcon
} from '@mui/icons-material';
import { useAuth } from '../AuthContext';
import { ActionLogDrawer } from './ActionLogDrawer';

interface SideDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const SideDrawer: React.FC<SideDrawerProps> = ({ open, onClose }) => {
  const { logout } = useAuth();
  const [actionLogOpen, setActionLogOpen] = useState(false);

  const handleActionLogClick = () => {
    setActionLogOpen(true);
    onClose();
  };

  return (
    <>
      <Drawer
        anchor="right"
        open={open}
        onClose={onClose}
        PaperProps={{
          sx: {
            width: 280,
            backgroundColor: 'primary.main',
            color: 'white'
          }
        }}
      >
        <Box sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>Menu</Typography>
          <Divider sx={{ backgroundColor: 'rgba(255,255,255,0.3)', mb: 2 }} />
          <List>
            <ListItemButton
              onClick={handleActionLogClick}
              sx={{
                borderRadius: 1,
                mb: 1,
                '&:hover': { backgroundColor: 'rgba(255,255,255,0.1)' }
              }}
            >
              <ListItemIcon sx={{ color: 'white' }}>
                <DescriptionIcon />
              </ListItemIcon>
              <ListItemText primary="Action Log" />
            </ListItemButton>
          </List>
          <Divider sx={{ backgroundColor: 'rgba(255,255,255,0.3)', my: 2 }} />
          <Button
            fullWidth
            variant="outlined"
            startIcon={<LogoutIcon />}
            onClick={() => { logout(); onClose(); }}
            sx={{
              mt: 1,
              color: 'white',
              borderColor: 'white',
              '&:hover': {
                borderColor: 'white',
                backgroundColor: 'rgba(255,255,255,0.1)'
              }
            }}
          >
            Logout
          </Button>
        </Box>
      </Drawer>

      <ActionLogDrawer
        open={actionLogOpen}
        onClose={() => setActionLogOpen(false)}
      />
    </>
  );
};