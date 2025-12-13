import React from 'react';

const MainMenu = ({ onNavigate, user, userProfile, onLogin, onLogout }) => {
  return (
    <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white relative overflow-hidden">
        {/* User Info / Login - Only show for signed-in users */}
        {user && (
            <div className="absolute top-4 right-4 z-20">
                <div className="flex flex-col items-end gap-2">
                    <div className="flex items-center gap-4 bg-gray-800/80 p-2 rounded-lg border border-gray-700">
                        <div className="flex items-center gap-2">
                            {user.photoURL ? (
                                <img src={user.photoURL} alt="User" className="w-8 h-8 rounded-full border border-blue-500" />
                            ) : (
                                <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold">
                                    {user.email ? user.email[0].toUpperCase() : 'U'}
                                </div>
                            )}
                            <div className="flex flex-col">
                                <span className="text-sm font-bold text-gray-300 max-w-[150px] truncate leading-none">
                                    {user.displayName || user.email}
                                </span>
                                {userProfile && (
                                    <span className="text-[10px] text-yellow-500 font-mono mt-1">
                                        {userProfile.gold} Gold
                                    </span>
                                )}
                            </div>
                        </div>
                        <button 
                            onClick={onLogout} 
                            className="text-xs text-red-400 hover:text-red-300 font-bold border border-red-900/50 bg-red-900/20 px-2 py-1 rounded hover:bg-red-900/40 transition-colors"
                        >
                            LOGOUT
                        </button>
                    </div>
                </div>
            </div>
        )}

        {/* Background Animation */}
        <div className="absolute inset-0 z-0 opacity-20">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-blue-500 rounded-full blur-[100px] animate-pulse"></div>
        </div>

        <div className="z-10 text-center space-y-8">
            <h1 className="text-6xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500 drop-shadow-2xl">
                VORTEX WARS
            </h1>
            
            <div className="flex flex-col gap-4 w-64 mx-auto">
                <MenuButton onClick={() => onNavigate('MAP_SELECT')} color="blue">PLAY</MenuButton>
                <MenuButton onClick={() => onNavigate('LOBBY')} color="purple">MULTIPLAYER</MenuButton>
                {user && (
                    <>
                        <MenuButton onClick={() => onNavigate('MAP_EDITOR')} color="green">MAP EDITOR</MenuButton>
                        <MenuButton onClick={() => onNavigate('PROFILE')} color="gray">PROFILE</MenuButton>
                        <MenuButton onClick={() => onNavigate('SHOP')} color="yellow">SHOP</MenuButton>
                        <MenuButton onClick={() => onNavigate('SETTINGS')} color="gray">SETTINGS</MenuButton>
                    </>
                )}
            </div>
        </div>
        
        {user && (
            <footer className="absolute bottom-4 text-gray-600 text-xs">
                v1.3.1
            </footer>
        )}
    </div>
  );
};

const MenuButton = ({ children, onClick, color }) => {
    const colorClasses = {
        blue: 'bg-blue-600 hover:bg-blue-500 border-blue-800 text-white shadow-[0_0_15px_rgba(37,99,235,0.5)]',
        green: 'bg-emerald-600 hover:bg-emerald-500 border-emerald-800 text-white shadow-[0_0_15px_rgba(16,185,129,0.5)]',
        yellow: 'bg-yellow-600 hover:bg-yellow-500 border-yellow-800 text-white shadow-[0_0_15px_rgba(202,138,4,0.5)]',
        purple: 'bg-purple-600 hover:bg-purple-500 border-purple-800 text-white shadow-[0_0_15px_rgba(147,51,234,0.5)]',
        gray: 'bg-gray-700 hover:bg-gray-600 border-gray-900 text-gray-200'
    };

    return (
        <button 
            onClick={onClick}
            className={`
                py-3 px-6 rounded-lg font-bold tracking-widest text-lg
                border-b-4 active:border-b-0 active:translate-y-1 transition-all duration-150
                ${colorClasses[color] || colorClasses.gray}
            `}
        >
            {children}
        </button>
    );
};

export default MainMenu;
