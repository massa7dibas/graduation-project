module logic_unit_v1(
    input [3:0] A,
    input [3:0] B,
    input [2:0] operation,
    output [3:0] R
);
    assign R = (operation == 3'b000) ? ~(A | B) :
               (operation == 3'b001) ? ~(A & B) :
               (operation == 3'b010) ?  (A ^ B) :
                                      4'b0000;
endmodule

module arithmetic_unit_v1(
    input [3:0] A,
    input [3:0] B,
    input [2:0] operation,
    output reg [3:0] R,
    output reg carry
);
    reg [4:0] sum;

    always @(*) begin
        R = 4'b0000;
        carry = 1'b0;
        sum = 5'b00000;

        case (operation)
            3'b011: begin
                sum = {1'b0, A} + {1'b0, B};
                R = sum[3:0];
                carry = sum[4];
            end
            3'b100: begin
                R = $signed(A) + $signed(B);
            end
            3'b101: begin
                R = $signed(A) - $signed(B);
            end
            default: begin
                R = 4'b0000;
                carry = 1'b0;
            end
        endcase
    end
endmodule

module multiplication_unit_v1(
    input [3:0] A,
    input [3:0] B,
    input [2:0] operation,
    output [7:0] P
);
    wire signed [7:0] Ps;
    wire [7:0] Pu;

    assign Pu = A * B;
    assign Ps = $signed({{4{A[3]}}, A}) * $signed({{4{B[3]}}, B});
    assign P = (operation == 3'b111) ? Ps : Pu;
endmodule

module ALU(
    input [3:0] A,
    input [3:0] B,
    input [2:0] operation,
    output reg [3:0] X,
    output reg [3:0] Y,
    output reg C
);
    wire [3:0] logic_result;
    wire [3:0] arithmetic_result;
    wire arithmetic_carry;
    wire [7:0] multiplication_result;

    logic_unit_v1 lu(A, B, operation, logic_result);
    arithmetic_unit_v1 au(A, B, operation, arithmetic_result, arithmetic_carry);
    multiplication_unit_v1 mu(A, B, operation, multiplication_result);

    always @(*) begin
        X = 4'b0000;
        Y = 4'b0000;
        C = 1'b0;

        case (operation)
            3'b000,
            3'b001,
            3'b010: begin
                X = logic_result;
            end
            3'b011,
            3'b100,
            3'b101: begin
                X = arithmetic_result;
                C = arithmetic_carry;
            end
            3'b110,
            3'b111: begin
                X = multiplication_result[3:0];
                Y = multiplication_result[7:4];
            end
            default: begin
                X = 4'b0000;
                Y = 4'b0000;
                C = 1'b0;
            end
        endcase
    end
endmodule
