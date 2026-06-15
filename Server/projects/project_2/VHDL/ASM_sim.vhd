library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity ASM_sim is
end ASM_sim;

architecture Behavioral of ASM_sim is
component ASM is
port (  CLK    : in  STD_LOGIC;
        RESET  : in  STD_LOGIC;
        S      : in  STD_LOGIC;
        Data   : in  STD_LOGIC_VECTOR (31 downto 0);
        Length : out STD_LOGIC_VECTOR (5 downto 0);
        Done   : out STD_LOGIC);
end component;

signal CLK    : STD_LOGIC := '0';
signal RESET  : STD_LOGIC := '1';
signal S      : STD_LOGIC := '0';
signal Data   : STD_LOGIC_VECTOR (31 downto 0) := (others => '0');
signal Length : STD_LOGIC_VECTOR (5 downto 0) := (others => '0');
signal Done   : STD_LOGIC := '0';

constant clk_period : time := 2 ns;
begin

uut: ASM
port map (CLK => CLK,
          RESET => RESET,
          S => S,
          Data => Data,
          Length => Length,
          Done => Done);

clk_process : process
begin
while now < 1300 ns loop
CLK <= '0';
wait for clk_period/2;
CLK <= '1';
wait for clk_period/2;
end loop;
wait;
end process;

stim_proc : process
begin
RESET <= '0';
S <= '0';
wait for 5*clk_period;
RESET <= '1';
wait for clk_period;

Data <= "10011100010100001110011110101001";
S <= '1';
wait for 2*clk_period;
S <= '0';
wait until Done='1';
wait for clk_period/2;
wait until Done='0';
wait for clk_period;

Data <= "01110000001001011100001011111010";
S <= '1';
wait for 2*clk_period;
S <= '0';
wait until Done='1';
wait for clk_period/2;
wait until Done='0';
wait for clk_period;

Data <= "11111111111111111111111111111111";
S <= '1';
wait for 2*clk_period;
S <= '0';
wait until Done='1';
wait for clk_period/2;
wait until Done='0';
wait for clk_period;

Data <= "10010000100111110111010000000000";
S <= '1';
wait for 2*clk_period;
S <= '0';
wait until Done='1';
wait for clk_period/2;
wait until Done='0';
wait for clk_period;

Data <= "00000000000000000000000000000000";
S <= '1';
wait for 2*clk_period;
S <= '0';
wait until Done='1';
wait for clk_period/2;

wait;
end process;

end Behavioral;
