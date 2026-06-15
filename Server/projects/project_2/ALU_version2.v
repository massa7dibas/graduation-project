module bit_logic_v2(
    input a,
    input b,
    output nor_o,
    output nand_o,
    output xor_o
);
    nor(nor_o, a, b);
    nand(nand_o, a, b);
    xor(xor_o, a, b);
endmodule

module calculator_v2(
    input [3:0] A,
    input [3:0] B,
    input [2:0] sel,
    output reg [7:0] value,
    output reg flag
);
    integer i;
    reg signed [3:0] sa;
    reg signed [3:0] sb;
    reg signed [7:0] smul;

    always @(*) begin
        value = 8'b00000000;
        flag = 1'b0;
        sa = A;
        sb = B;
        smul = 8'sb00000000;

        if (sel == 3'b011) begin
            {flag, value[3:0]} = {1'b0, A} + {1'b0, B};
        end else if (sel == 3'b100) begin
            value[3:0] = sa + sb;
        end else if (sel == 3'b101) begin
            value[3:0] = sa - sb;
        end else if (sel == 3'b110) begin
            for (i = 0; i < 4; i = i + 1) begin
                if (B[i] == 1'b1) begin
                    value = value + ({4'b0000, A} << i);
                end
            end
        end else if (sel == 3'b111) begin
            smul = $signed({{4{A[3]}}, A}) * $signed({{4{B[3]}}, B});
            value = smul;
        end
    end
endmodule

module ALU(
    input [3:0] A,
    input [3:0] B,
    input [2:0] operation,
    output [3:0] X,
    output [3:0] Y,
    output C
);
    wire [3:0] nres;
    wire [3:0] ares;
    wire [3:0] xres;
    wire [7:0] numeric;
    wire numeric_carry;

    bit_logic_v2 g0(A[0], B[0], nres[0], ares[0], xres[0]);
    bit_logic_v2 g1(A[1], B[1], nres[1], ares[1], xres[1]);
    bit_logic_v2 g2(A[2], B[2], nres[2], ares[2], xres[2]);
    bit_logic_v2 g3(A[3], B[3], nres[3], ares[3], xres[3]);

    calculator_v2 calc(A, B, operation, numeric, numeric_carry);

    assign X = (operation == 3'b000) ? nres :
               (operation == 3'b001) ? ares :
               (operation == 3'b010) ? xres :
               (operation == 3'b011) ? numeric[3:0] :
               (operation == 3'b100) ? numeric[3:0] :
               (operation == 3'b101) ? numeric[3:0] :
               (operation == 3'b110) ? numeric[3:0] :
               (operation == 3'b111) ? numeric[3:0] :
                                      4'b0000;

    assign Y = (operation == 3'b110 || operation == 3'b111) ? numeric[7:4] : 4'b0000;
    assign C = (operation == 3'b011) ? numeric_carry : 1'b0;
endmodule
