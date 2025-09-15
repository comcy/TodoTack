export interface Theme {
  name: string;
  colors: {
    border: string;
    selectedBg: string;
    selectedFg: string;
    hoverBg: string;
    overdue: string;
    soon: string;
    reminderBg: string;
    reminderFg: string;
  };
}

export const defaultTheme: Theme = {
  name: 'default',
  colors: {
    border: 'cyan',
    selectedBg: 'cyan',
    selectedFg: 'black',
    hoverBg: 'blue',
    overdue: 'red',
    soon: 'magenta',
    reminderBg: 'yellow',
    reminderFg: 'black',
  }
};

export const darkAltTheme: Theme = {
  name: 'dark-alt',
  colors: {
    border: 'grey',
    selectedBg: 'green',
    selectedFg: 'black',
    hoverBg: 'blue',
    overdue: 'red',
    soon: 'light-magenta',
    reminderBg: 'light-yellow',
    reminderFg: 'black',
  }
};

export function loadTheme(name?: string): Theme {
  switch(name) {
    case 'dark-alt': return darkAltTheme;
    default: return defaultTheme;
  }
}
