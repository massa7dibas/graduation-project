library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity ASM is
port (  CLK    : in  STD_LOGIC;
        RESET  : in  STD_LOGIC;
        S      : in  STD_LOGIC;
        Data   : in  STD_LOGIC_VECTOR (31 downto 0);
        Length : out STD_LOGIC_VECTOR (5 downto 0);
        Done   : out STD_LOGIC);
end ASM;

architecture BEHAVIOR of ASM is
type state_type is (T0,T1,T2,T3);
signal current_state,next_state : state_type;
signal A_reg : STD_LOGIC_VECTOR (31 downto 0);
signal cnt,max : UNSIGNED (5 downto 0);
constant ALL_ONES : STD_LOGIC_VECTOR (31 downto 0) := (others => '1');
begin

state_register : process(CLK,RESET)
begin
if (RESET='0') then
current_state <= T0;
elsif (CLK'event and CLK='1') then
current_state <= next_state;
end if;
end process;

next_state_process : process(S,current_state,A_reg)
begin
case current_state is
when T0 => if (S='0') then
next_state <= T0;
else
next_state <= T1;
end if;

when T1 => if (A_reg=ALL_ONES) then
next_state <= T0;
else
next_state <= T2;
end if;

when T2 => next_state <= T3;
when T3 => next_state <= T1;
end case;
end process;

output_process : process(CLK,RESET)
begin
if (RESET='0') then
A_reg <= (others => '1');
cnt <= (others => '0');
max <= (others => '0');
Length <= (others => '0');
Done <= '0';
elsif (CLK'event and CLK='1') then
case current_state is
when T0 => Done <= '0';
           Length <= STD_LOGIC_VECTOR(max);
           if (S='1') then
           A_reg <= Data;
           cnt <= (others => '0');
           max <= (others => '0');
           end if;

when T1 => if (A_reg=ALL_ONES) then
           Done <= '1';
           Length <= STD_LOGIC_VECTOR(max);
           else
           Done <= '0';
           end if;

when T2 => if (A_reg(0)='1') then
           cnt <= (others => '0');
           else
           cnt <= cnt + 1;
           end if;

when T3 => A_reg <= '1' & A_reg(31 downto 1);
           if (cnt > max) then
           max <= cnt;
           Length <= STD_LOGIC_VECTOR(cnt);
           else
           Length <= STD_LOGIC_VECTOR(max);
           end if;
end case;
end if;
end process;

end BEHAVIOR;
