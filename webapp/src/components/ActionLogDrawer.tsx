import React, { useState, useEffect } from 'react';
import {
  Drawer,
  Box,
  Typography,
  CircularProgress,
  Alert,
  Collapse,
  IconButton,
  Divider,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip
} from '@mui/material';
import {
  ExpandMore as ExpandMoreIcon,
  ChevronRight as ChevronRightIcon,
  CalendarToday as CalendarIcon,
  Event as EventIcon,
  Today as TodayIcon,
  Close as CloseIcon
} from '@mui/icons-material';
import { api } from '../api';
import type { YearGroup, MonthGroup, DayGroup, LogEntry } from '../types';
import { useAuth } from '../AuthContext';

interface ActionLogDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const ActionLogDrawer: React.FC<ActionLogDrawerProps> = ({ open, onClose }) => {
  const [years, setYears] = useState<YearGroup[]>([]);
  const [months, setMonths] = useState<{ [year: number]: MonthGroup[] }>({});
  const [days, setDays] = useState<{ [monthKey: string]: DayGroup[] }>({});
  const [logs, setLogs] = useState<{ [date: string]: LogEntry[] }>({});
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const [error, setError] = useState('');

  const [expandedYears, setExpandedYears] = useState<Set<number>>(new Set());
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());

  const [loadingMonths, setLoadingMonths] = useState<{ [year: number]: boolean }>({});
  const [loadingDays, setLoadingDays] = useState<{ [monthKey: string]: boolean }>({});
  const [loadingLogs, setLoadingLogs] = useState<{ [date: string]: boolean }>({});

  useEffect(() => {
    if (open) {
      loadYears();
    }
  }, [open, user]);

  const loadYears = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await api.getActionLogYears(user?.id);
      setYears(response.data);
    } catch (error) {
      console.error('Error loading years:', error);
      setError('Failed to load action log years');
    } finally {
      setLoading(false);
    }
  };

  const toggleYear = async (year: number) => {
    const newExpanded = new Set(expandedYears);
    if (newExpanded.has(year)) {
      newExpanded.delete(year);
    } else {
      newExpanded.add(year);
      if (!months[year]) {
        await loadMonths(year);
      }
    }
    setExpandedYears(newExpanded);
  };

  const loadMonths = async (year: number) => {
    try {
      setLoadingMonths(prev => ({ ...prev, [year]: true }));

      const response = await api.getActionLogMonths(year, user?.id);

      setMonths(prev => ({ ...prev, [year]: response.data }));
    } catch (error) {
      console.error('Error loading months:', error);
      setError(`Failed to load months for year ${year}`);
    } finally {
      setLoadingMonths(prev => ({ ...prev, [year]: false }));
    }
  };

  const toggleMonth = async (year: number, month: string) => {
    const monthKey = `${year}-${month}`;
    const newExpanded = new Set(expandedMonths);
    if (newExpanded.has(monthKey)) {
      newExpanded.delete(monthKey);
    } else {
      newExpanded.add(monthKey);
      if (!days[monthKey]) {
        await loadDays(year, month);
      }
    }
    setExpandedMonths(newExpanded);
  };

  const loadDays = async (year: number, month: string) => {
    const monthKey = `${year}-${month}`;
    try {
      setLoadingDays(prev => ({ ...prev, [monthKey]: true }));

      const response = await api.getActionLogDays(year, month, user?.id);

      setDays(prev => ({ ...prev, [monthKey]: response.data }));
    } catch (error) {
      console.error('Error loading days:', error);
      setError(`Failed to load days for ${monthKey}`);
    } finally {
      setLoadingDays(prev => ({ ...prev, [monthKey]: false }));
    }
  };

  const toggleDay = async (date: string) => {
    const newExpanded = new Set(expandedDays);
    if (newExpanded.has(date)) {
      newExpanded.delete(date);
    } else {
      newExpanded.add(date);
      if (!logs[date]) {
        await loadLogs(date);
      }
    }
    setExpandedDays(newExpanded);
  };

  const loadLogs = async (date: string) => {
    try {
      setLoadingLogs(prev => ({ ...prev, [date]: true }));

      const response = await api.getActionLogsForDate(date, user?.id);

      setLogs(prev => ({ ...prev, [date]: response.data }));
    } catch (error) {
      console.error('Error loading logs:', error);
      setError(`Failed to load logs for ${date}`);
    } finally {
      setLoadingLogs(prev => ({ ...prev, [date]: false }));
    }
  };

  const getMonthName = (monthNum: string) => {
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
                   'July', 'August', 'September', 'October', 'November', 'December'];
    return months[parseInt(monthNum) - 1] || monthNum;
  };

  const formatDate = (date: string) => {
    const d = new Date(date);
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const formatTimestamp = (timestamp: string) => {
    const d = new Date(timestamp);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  };

  const getActionColor = (actionType: string) => {
    switch (actionType.toLowerCase()) {
      case 'create': return 'success';
      case 'update': return 'info';
      case 'delete': return 'error';
      case 'hash_change': return 'warning';
      default: return 'default';
    }
  };

  const renderLogEntry = (log: LogEntry, index: number) => (
    <TableRow key={index} sx={{ '&:hover': { backgroundColor: 'rgba(0,0,0,0.02)' } }}>
      <TableCell sx={{ fontSize: '0.85rem' }}>{formatTimestamp(log.timestamp)}</TableCell>
      <TableCell sx={{ fontSize: '0.85rem' }}>{log.email}</TableCell>
      <TableCell>
        <Chip
          label={log.actionType}
          color={getActionColor(log.actionType)}
          size="small"
          sx={{ mr: 0.5 }}
        />
        <Chip
          label={log.entityType}
          variant="outlined"
          size="small"
        />
      </TableCell>
      <TableCell sx={{ fontSize: '0.85rem', maxWidth: 300 }}>
        {log.beforeState && (
          <Box sx={{ mb: 1 }}>
            <Typography variant="caption" sx={{ fontWeight: 'bold', color: 'error.main' }}>
              Before:
            </Typography>
            <pre style={{ fontSize: '0.75rem', margin: 0, whiteSpace: 'pre-wrap' }}>
              {JSON.stringify(log.beforeState, null, 2)}
            </pre>
          </Box>
        )}
        {log.afterState && (
          <Box>
            <Typography variant="caption" sx={{ fontWeight: 'bold', color: 'success.main' }}>
              After:
            </Typography>
            <pre style={{ fontSize: '0.75rem', margin: 0, whiteSpace: 'pre-wrap' }}>
              {JSON.stringify(log.afterState, null, 2)}
            </pre>
          </Box>
        )}
      </TableCell>
    </TableRow>
  );

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 1600 },
          backgroundColor: '#f5f5f5'
        }
      }}
    >
      <Box sx={{ p: 3 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="h5" sx={{ fontWeight: 'bold' }}>
            Action Logs
          </Typography>
          <IconButton onClick={onClose} size="small">
            <CloseIcon />
          </IconButton>
        </Box>
        <Divider sx={{ mb: 3 }} />

        {loading && (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress />
          </Box>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
            {error}
          </Alert>
        )}

        {!loading && years.length === 0 && (
          <Alert severity="info">No action logs found.</Alert>
        )}

        {/* Years Level */}
        {years.map((yearGroup) => (
          <Box key={yearGroup.year} sx={{ mb: 2 }}>
            <Paper
              elevation={2}
              sx={{
                p: 2,
                cursor: 'pointer',
                backgroundColor: 'rgba(33, 150, 243, 0.08)',
                '&:hover': { backgroundColor: 'rgba(33, 150, 243, 0.12)' },
                transition: 'all 0.2s'
              }}
              onClick={() => toggleYear(yearGroup.year)}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <IconButton size="small" sx={{ color: 'primary.main' }}>
                  {expandedYears.has(yearGroup.year) ? <ExpandMoreIcon /> : <ChevronRightIcon />}
                </IconButton>
                <CalendarIcon sx={{ color: 'primary.main' }} />
                <Typography variant="h6" sx={{ fontWeight: 'bold', color: 'primary.main' }}>
                  {yearGroup.year}
                </Typography>
                <Chip label={`${yearGroup.count} logs`} size="small" color="primary" variant="outlined" />
              </Box>
            </Paper>

            {/* Months Level */}
            <Collapse in={expandedYears.has(yearGroup.year)}>
              <Box sx={{ ml: 4, mt: 1 }}>
                {loadingMonths[yearGroup.year] && (
                  <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                    <CircularProgress size={24} />
                  </Box>
                )}
                {months[yearGroup.year]?.map((monthGroup) => {
                  const monthKey = `${yearGroup.year}-${monthGroup.month}`;
                  return (
                    <Box key={monthKey} sx={{ mb: 1 }}>
                      <Paper
                        elevation={1}
                        sx={{
                          p: 1.5,
                          cursor: 'pointer',
                          backgroundColor: 'rgba(76, 175, 80, 0.06)',
                          '&:hover': { backgroundColor: 'rgba(76, 175, 80, 0.1)' },
                          transition: 'all 0.2s'
                        }}
                        onClick={() => toggleMonth(yearGroup.year, monthGroup.month)}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <IconButton size="small" sx={{ color: 'success.main' }}>
                            {expandedMonths.has(monthKey) ? <ExpandMoreIcon /> : <ChevronRightIcon />}
                          </IconButton>
                          <EventIcon sx={{ color: 'success.main' }} />
                          <Typography variant="body1" sx={{ fontWeight: 'bold', color: 'success.main' }}>
                            {getMonthName(monthGroup.month)}
                          </Typography>
                          <Chip label={`${monthGroup.count} logs`} size="small" color="success" variant="outlined" />
                        </Box>
                      </Paper>

                      {/* Days Level */}
                      <Collapse in={expandedMonths.has(monthKey)}>
                        <Box sx={{ ml: 4, mt: 1 }}>
                          {loadingDays[monthKey] && (
                            <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                              <CircularProgress size={20} />
                            </Box>
                          )}
                          {days[monthKey]?.map((dayGroup) => (
                            <Box key={dayGroup.date} sx={{ mb: 1 }}>
                              <Paper
                                elevation={0}
                                sx={{
                                  p: 1.5,
                                  cursor: 'pointer',
                                  backgroundColor: 'rgba(158, 158, 158, 0.05)',
                                  '&:hover': { backgroundColor: 'rgba(158, 158, 158, 0.1)' },
                                  transition: 'all 0.2s'
                                }}
                                onClick={() => toggleDay(dayGroup.date)}
                              >
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                  <IconButton size="small" sx={{ color: 'text.secondary' }}>
                                    {expandedDays.has(dayGroup.date) ? <ExpandMoreIcon /> : <ChevronRightIcon />}
                                  </IconButton>
                                  <TodayIcon sx={{ color: 'text.secondary' }} />
                                  <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                                    {formatDate(dayGroup.date)}
                                  </Typography>
                                  <Chip
                                    label={`${dayGroup.count} logs`}
                                    size="small"
                                    variant="outlined"
                                  />
                                  {dayGroup.status === 'active' && (
                                    <Chip
                                      label="Active"
                                      size="small"
                                      color="warning"
                                    />
                                  )}
                                </Box>
                              </Paper>

                              {/* Log Entries Table */}
                              <Collapse in={expandedDays.has(dayGroup.date)}>
                                <Box sx={{ ml: 4, mt: 1, mb: 2 }}>
                                  {loadingLogs[dayGroup.date] && (
                                    <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                                      <CircularProgress size={18} />
                                    </Box>
                                  )}
                                  {logs[dayGroup.date] && (
                                    <TableContainer component={Paper} elevation={1}>
                                      <Table size="small">
                                        <TableHead>
                                          <TableRow sx={{ backgroundColor: 'rgba(0,0,0,0.04)' }}>
                                            <TableCell sx={{ fontWeight: 'bold' }}>Time</TableCell>
                                            <TableCell sx={{ fontWeight: 'bold' }}>User</TableCell>
                                            <TableCell sx={{ fontWeight: 'bold' }}>Action</TableCell>
                                            <TableCell sx={{ fontWeight: 'bold' }}>Changes</TableCell>
                                          </TableRow>
                                        </TableHead>
                                        <TableBody>
                                          {logs[dayGroup.date].map(renderLogEntry)}
                                        </TableBody>
                                      </Table>
                                    </TableContainer>
                                  )}
                                </Box>
                              </Collapse>
                            </Box>
                          ))}
                        </Box>
                      </Collapse>
                    </Box>
                  );
                })}
              </Box>
            </Collapse>
          </Box>
        ))}
      </Box>
    </Drawer>
  );
};
